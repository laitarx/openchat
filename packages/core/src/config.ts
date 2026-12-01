export * as Config from "./config.js"

import { makeLocationNode } from "@opencode/util/effect/app-node"
import path from "path"
import { isDeepStrictEqual } from "node:util"
import { isRecord } from "@opencode/util/record"
import { applyEdits, modify, type ParseError, parse } from "jsonc-parser"
import * as nodeFS from "node:fs/promises"
import { Context, Effect, FiberHandle, FiberMap, Layer, Option, PubSub, Ref, Schema, Semaphore, Stream } from "effect"
import { Directory, Document, Info, type Patch, type Entry, Event } from "@opencode/schema/config"
import { App } from "./app.js"
import { Credential } from "./credential.js"
import { FlagResolve } from "./flag/resolve.js"
import { Bus } from "./bus.js"
import { Watcher } from "./filesystem/watcher.js"
import { FSUtil } from "@opencode/util/fs-util"
import { Global } from "@opencode/util/global"
import { Location } from "./location.js"
import { AbsolutePath } from "./schema.js"
import { ConfigVariable } from "./config/variable.js"
import { ConfigNormalize } from "./config/normalize.js"
import { ConfigDiscovery } from "./config/discovery.js"
import { ConfigWatch } from "./config/watch.js"
import { ConfigIntegration } from "./config/integration.js"
import { ConfigManaged } from "./config/managed.js"
import { ManagedPolicy } from "./managed-policy.js"
import { Connection } from "@opencode/schema/connection"
import { WellKnown } from "./wellknown.js"
import { AppProcess } from "@opencode/util/process"
import { ChildProcess } from "effect/process"

export function latest<K extends keyof Info>(entries: readonly Entry[], key: K): Info[K] | undefined {
  return entries.findLast((entry): entry is Document => entry.type === "document" && entry.info[key] !== undefined)
    ?.info[key]
}

export type IntegrationResult = ConfigIntegration.IntegrationResult

export interface Interface {
  /** Returns location config documents and discovery sources from lowest to highest priority. */
  readonly entries: () => Effect.Effect<Entry[]>
  /** Compatibility roots consumed by internal compatibility plugins. */
  readonly compatibility?: () => Effect.Effect<{
    readonly claude: readonly AbsolutePath[]
    readonly agents: readonly AbsolutePath[]
  }>
  /**
   * Streams raw filesystem updates under config roots. Config owns root
   * topology and watch reconciliation; domain owners filter this feed for the
   * source files they parse and rebuild their own state.
   */
  readonly changes: () => Stream.Stream<Watcher.Update>
  /** Updates supported global config fields while preserving unrelated JSONC content. */
  readonly update?: (patch: Patch) => Effect.Effect<void, FSUtil.Error>
  /**
   * Replaces, or clears with `undefined`, the document an integration connection contributes. It loads right after
   * managed policies: its settings layer below remote, user, and project config, while its policies outrank theirs.
   * Changing it reloads config like any other source.
   */
  readonly integration?: (
    integrationID: ConfigIntegration.Document["integrationID"],
    document: ConfigIntegration.Document | undefined,
  ) => Effect.Effect<IntegrationResult>
}

export const Options = Schema.Struct({
  project: Schema.optional(Schema.Boolean),
  // false skips the system and global config dirs, ~/.claude, and ~/.agents;
  // wellknown, file, and content entries still load.
  global: Schema.optional(Schema.Boolean),
  system: Schema.optional(Schema.Union([Schema.Boolean, Schema.String])),
  // false skips ~/.claude and project .claude dirs.
  claude: Schema.optional(Schema.Boolean),
  file: Schema.optional(Schema.String),
  content: Schema.optional(Schema.String),
})
export type Options = typeof Options.Type

export class Service extends Context.Service<Service, Interface>()("@opencode/Config") {}

export interface TestInterface extends Interface {
  /** Replaces the entries returned by subsequent entries() calls. */
  readonly setEntries: (entries: Entry[]) => Effect.Effect<void>
  /** Emits one filesystem update to every changes() subscriber. */
  readonly emitChange: (update: Watcher.Update) => Effect.Effect<void>
}

export class Test extends Context.Service<Test, TestInterface>()("@opencode/Config/Test") {}

/** In-memory config for tests: static entries with replaceable state and a test-driven change feed. */
export const testLayer = (
  initial: Entry[] = [],
  compatibility: { readonly claude: readonly AbsolutePath[]; readonly agents: readonly AbsolutePath[] } = {
    claude: [],
    agents: [],
  },
) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const entries = yield* Ref.make(initial)
      const integrations = yield* Ref.make(new Map<string, ConfigIntegration.Document>())
      const updates = yield* PubSub.unbounded<Watcher.Update>()
      const service = Test.of({
        entries: () =>
          Effect.all([Ref.get(integrations), Ref.get(entries)]).pipe(
            Effect.map(([documents, entries]) => [...documents.values(), ...entries]),
          ),
        compatibility: () => Effect.succeed(compatibility),
        changes: () => Stream.fromPubSub(updates),
        setEntries: (next) => Ref.set(entries, next),
        emitChange: (update) => PubSub.publish(updates, update).pipe(Effect.asVoid),
        integration: (integrationID, document) =>
          Ref.update(integrations, (current) => {
            // Like config, keeps the document it holds when handed a deep-equal one.
            if (isDeepStrictEqual(current.get(integrationID), document)) return current
            const next = new Map(current)
            next.delete(integrationID)
            return document ? next.set(integrationID, document) : next
          }).pipe(
            Effect.andThen(Ref.get(integrations)),
            Effect.map((documents): IntegrationResult => {
              const document = documents.get(integrationID)
              return document ? { _tag: "Applied", document } : { _tag: "Cleared" }
            }),
          ),
      })
      return Context.empty().pipe(Context.add(Service, service), Context.add(Test, service))
    }),
  )

export const layer = (options?: Options) =>
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const fs = yield* FSUtil.Service
      const location = yield* Location.Service
      const watcher = yield* Watcher.Service
      const bus = yield* Bus.Service
      const credentials = yield* Credential.Service
      const globalService = yield* Global.Service
      const wellknown = yield* WellKnown.Service
      const processes = yield* AppProcess.Service
      const app = yield* App.Service
      const overrides = yield* FlagResolve.Overrides
      const integrations = new Map<string, ConfigIntegration.Document>()
      // Integrations set their documents from outside this layer, so their reloads run with its services.
      const context = yield* Effect.context<FSUtil.Service | Global.Service | Location.Service>()
      const reloadLock = Semaphore.makeUnsafe(1)
      const updateLock = Semaphore.makeUnsafe(1)
      const decodeOptions = { errors: "all", onExcessProperty: "ignore" } as const
      const decodeInfo = Schema.decodeUnknownOption(Info, decodeOptions)
      const parseInfo = Effect.fn("Config.parseInfo")(function* (text: string, source: string) {
        const errors: ParseError[] = []
        const input: unknown = parse(text, errors, { allowTrailingComma: true })
        if (errors.length) {
          yield* Effect.logWarning("configuration normalization diagnostic", {
            source,
            path: "$",
            kind: "invalid",
            action: "rejected malformed JSON or JSONC document",
          })
          return
        }
        const result = ConfigNormalize.normalize(input)
        // Every reload repeats routine notes. Rejected configs and dropped malformed or removed settings need a warning.
        yield* Effect.forEach(result.diagnostics, (diagnostic) => {
          const warn = result.type === "rejected" || diagnostic.kind === "invalid" || diagnostic.kind === "removed"
          const log = warn ? Effect.logWarning : Effect.logDebug
          return log("configuration normalization diagnostic", {
            source,
            path: diagnostic.path[0] === "$" ? "$" : `$.${diagnostic.path.join(".")}`,
            kind: diagnostic.kind,
            action: diagnostic.message,
          })
        })
        if (result.type === "rejected") return
        const info = Option.getOrUndefined(decodeInfo(result.encoded))
        if (info) return info
        yield* Effect.logWarning("configuration normalization diagnostic", {
          source,
          path: "$",
          kind: "invalid",
          action: "rejected canonical configuration after final validation",
        })
      })

      const loadFile = Effect.fnUntraced(function* (filepath: string, references: Set<string>) {
        const text = yield* fs.readFileStringSafe(filepath)
        if (text === undefined) return
        references.add(filepath)
        const substituted = yield* ConfigVariable.substitute({ type: "path", path: filepath, text, references })
        const info = yield* parseInfo(substituted, filepath)
        if (!info) return
        return new Document({ type: "document", path: AbsolutePath.make(filepath), info })
      })

      const loadWellknownEntry = Effect.fnUntraced(function* (entry: WellKnown.Entry, references: Set<string>) {
        const auth = entry.manifest.auth
        const credential = (yield* credentials.list(entry.integrationID)).at(-1)
        const variables = auth && credential?.value.type === "key" ? { [auth.env]: credential.value.key } : undefined
        // Logging out drops the saved remote config, so the source supplies nothing until a fresh fetch succeeds.
        if (!variables) return yield* wellknown.clearCached(entry.origin).pipe(Effect.as([]))
        // A failed refresh keeps the last resolved config so remote providers and allowlists do not disappear.
        const configs = yield* wellknown
          .resolve(entry, variables)
          .pipe(
            Effect.catch((error) =>
              Effect.logWarning("failed to load wellknown config", { source: entry.origin, error }).pipe(
                Effect.andThen(wellknown.cached(entry.origin)),
              ),
            ),
          )
        return yield* Effect.forEach(configs, (config) =>
          ConfigVariable.substitute({
            type: "virtual",
            source: entry.origin,
            dir: entry.origin,
            text: JSON.stringify(config),
            env: variables,
            references,
          }).pipe(
            Effect.flatMap((text) => parseInfo(text, entry.origin)),
            Effect.map((info) =>
              info
                ? new ConfigIntegration.WellKnownDocument({
                    type: "document",
                    info,
                    integrationID: entry.integrationID,
                  })
                : undefined,
            ),
          ),
        ).pipe(Effect.map((documents) => documents.filter((document) => document !== undefined)))
      })

      const loadWellknown = Effect.fn("Config.loadWellknown")(function* (references: Set<string>) {
        const entries = yield* wellknown
          .entries()
          .pipe(
            Effect.catch((error) =>
              Effect.logWarning("failed to discover wellknown config", { error }).pipe(Effect.as([] as const)),
            ),
          )
        return yield* Effect.forEach(entries, (entry) =>
          loadWellknownEntry(entry, references).pipe(
            Effect.map((documents) => ({ integrationID: entry.integrationID, documents })),
          ),
        )
      })

      // `integration.use` decides whether an integration may supply anything. Only managed policies can withhold the
      // documents an integration delivers, so a project file can never strip the Console document carrying org policy.
      // A withheld document keeps its policies, so denying an integration never lifts the restrictions it carries.
      const supplies = Effect.fnUntraced(function* (
        lockdown: ReturnType<typeof ManagedPolicy.statements>,
        integrationID: string,
        connection?: Connection.Info,
      ) {
        const stored =
          connection?.type === "credential" ? yield* credentials.get(Credential.ID.make(connection.id)) : undefined
        const resource = ManagedPolicy.integrationResource(
          integrationID,
          stored ? ManagedPolicy.account(stored.value) : undefined,
        )
        return ManagedPolicy.decision(lockdown, "integration.use", resource) !== "deny"
      })

      const loadPreferences = Effect.fn("Config.loadPreferences")(function* (
        plist: AbsolutePath,
        references: Set<string>,
      ) {
        const result = yield* processes
          .run(ChildProcess.make("plutil", ["-convert", "json", "-o", "-", plist], { stdin: "ignore" }), {
            timeout: "10 seconds",
          })
          .pipe(Effect.flatMap(AppProcess.requireSuccess), Effect.option)
        if (Option.isNone(result)) {
          yield* Effect.logWarning("failed to convert managed preferences", { source: plist })
          return []
        }
        references.add(plist)
        const text = yield* ConfigVariable.substitute({
          type: "virtual",
          source: plist,
          dir: path.dirname(plist),
          text: ConfigDiscovery.stripPreferenceMetadata(result.value.stdout.toString()),
          references,
        })
        const info = yield* parseInfo(text, plist)
        return info ? [new Document({ type: "document", path: plist, info })] : []
      })

      const loadDirectory = Effect.fnUntraced(function* (directory: AbsolutePath, references: Set<string>) {
        return [
          ...(yield* Effect.forEach(ConfigDiscovery.names, (file) =>
            loadFile(path.join(directory, file), references),
          ).pipe(Effect.map((configs) => configs.filter((config): config is Document => config !== undefined)))),
          new Directory({ type: "directory", path: directory }),
        ]
      })

      const load = Effect.fn("Config.load")(function* (sources: ConfigDiscovery.Sources) {
        const references = new Set<string>()
        const direct = yield* Effect.forEach(sources.direct, (filepath) => loadFile(filepath, references)).pipe(
          Effect.orDie,
          Effect.map((entries) => entries.filter((entry): entry is Document => entry !== undefined)),
        )

        const explicit = sources.explicit
          ? yield* loadFile(sources.explicit, references).pipe(
              Effect.map((config) => (config ? [config] : [])),
              Effect.orDie,
            )
          : []
        const content =
          options?.content !== undefined
            ? yield* ConfigVariable.substitute({
                type: "virtual",
                source: "OPENCODE_CONFIG_CONTENT",
                dir: location.directory,
                text: options.content,
                references,
              }).pipe(
                Effect.flatMap((text) => parseInfo(text, "OPENCODE_CONFIG_CONTENT")),
                Effect.map((info) => (info ? [new Document({ type: "document", info })] : [])),
                Effect.orDie,
              )
            : []

        // Managed settings load last so they override everything, and MDM
        // preferences outrank the system directory as in V1. Policies evaluate
        // in reverse load order, so managed policies split off and load first
        // to keep final file-based authority.
        const managed = [
          ...(sources.system?.present ? yield* loadDirectory(sources.system.path, references).pipe(Effect.orDie) : []),
          ...(sources.preferences ? yield* loadPreferences(sources.preferences, references).pipe(Effect.orDie) : []),
        ]
        const managedPolicies = managed
          .flatMap((entry) =>
            entry.type === "document" && entry.info.policies
              ? [
                  new ConfigManaged.Document({
                    type: "document",
                    path: entry.path,
                    info: new Info({ policies: entry.info.policies }),
                  }),
                ]
              : [],
          )
          .toReversed()
        const managedSettings = managed.map((entry) =>
          entry.type === "document"
            ? new ConfigManaged.Document({ ...entry, info: new Info({ ...entry.info, policies: undefined }) })
            : entry,
        )
        // Integration documents load right after managed policies: every remote, user, and project layer overrides
        // their settings, and since policies evaluate earliest-loaded first, only managed policies outrank theirs.
        // Global entries sit below explicit and direct files; project directories rank above them.
        const globalSupplementary = sources.global
          ? yield* loadDirectory(sources.global, references).pipe(Effect.orDie)
          : []
        const projectSupplementary = yield* Effect.forEach(
          sources.project.filter((root) => root.present),
          (root) => loadDirectory(root.path, references),
        ).pipe(
          Effect.orDie,
          Effect.map((entries) => entries.flat()),
        )
        const lockdown = ManagedPolicy.statements(managedPolicies)
        const integrated = yield* Effect.forEach(integrations.values(), (document) =>
          supplies(lockdown, document.integrationID, document.connection).pipe(
            Effect.map((allowed) => ConfigIntegration.result(document, allowed)),
          ),
        )
        const wellknownDocuments = yield* Effect.forEach(yield* loadWellknown(references).pipe(Effect.orDie), (entry) =>
          supplies(lockdown, entry.integrationID).pipe(
            Effect.map((allowed) =>
              allowed
                ? entry.documents
                : entry.documents.map(
                    (document) =>
                      new ConfigIntegration.WellKnownDocument({
                        ...document,
                        info: new Info({ policies: document.info.policies }),
                      }),
                  ),
            ),
          ),
        )
        const below = [
          ...managedPolicies,
          ...integrated.map((result) => result.document),
          ...wellknownDocuments.flat(),
          ...globalSupplementary,
          ...explicit,
          ...direct,
          ...projectSupplementary,
        ]
        const above = [...content, ...managedSettings]
        // Config can't read the Flag service, which reads Config, so it resolves project_overlay from everything but
        // the overlay itself.
        const overlay = FlagResolve.resolve({ entries: [...below, ...above], channel: app.channel, overrides })
          .project_overlay.enabled
          ? yield* ConfigDiscovery.overlay(options)
          : undefined
        const effective = overlay ? { ...sources, project: [...sources.project, overlay] } : sources
        return {
          integrationResults: new Map(integrated.map((result) => [result.document.integrationID, result])),
          configs: [
            ...below,
            ...(overlay?.present ? yield* loadDirectory(overlay.path, references).pipe(Effect.orDie) : []),
            ...above,
          ],
          sources: effective,
          isInput: yield* ConfigWatch.inputs(effective, references),
        }
      })

      const initial = yield* ConfigDiscovery.discover(options)
      let { configs, isInput, sources, integrationResults } = yield* load(initial)
      const updates = yield* PubSub.unbounded<Watcher.Update>()
      const reloads = yield* PubSub.sliding<void>(1)
      // Readiness rescans recover writes made before a watch attached.
      const requestReload = PubSub.publish(reloads, undefined).pipe(Effect.asVoid)
      const watched = yield* FiberMap.make<string>()
      const reconcile = Effect.fn("Config.reconcileWatches")(function* (sources: ConfigDiscovery.Sources) {
        const plan = ConfigWatch.plan(sources)
        for (const key of Array.from(watched, ([key]) => key)) {
          if (!plan.has(key)) yield* FiberMap.remove(watched, key)
        }
        for (const [key, target] of plan) {
          let real = target.path
          const ready = Effect.gen(function* () {
            real = yield* fs.resolve(target.path)
            yield* requestReload
          })
          yield* watcher.subscribe(target, ready).pipe(
            Effect.flatMap(
              Stream.runForEach((update) =>
                Effect.gen(function* () {
                  yield* PubSub.publish(updates, update)
                  if (isInput(update.path)) return yield* requestReload
                  // Native watches can report the canonical path even after the root was deleted.
                  if (real === target.path || !FSUtil.contains(real, update.path)) return
                  if (isInput(path.join(target.path, path.relative(real, update.path)))) yield* requestReload
                }),
              ),
            ),
            FiberMap.run(watched, key, { onlyIfMissing: true, startImmediately: true }),
          )
        }
      })

      const reloadUnlocked = Effect.fn("Config.reload")(function* () {
        const next = yield* load(yield* ConfigDiscovery.discover(options))
        isInput = next.isInput
        integrationResults = next.integrationResults
        yield* reconcile(next.sources)
        const compatibilityChanged =
          !isDeepStrictEqual(sources.claude, next.sources.claude) ||
          !isDeepStrictEqual(sources.agents, next.sources.agents)
        if (isDeepStrictEqual(configs, next.configs) && !compatibilityChanged) return
        sources = next.sources
        configs = next.configs
        yield* bus.publish(Event.Updated, {})
      })

      const reload = () => reloadLock.withPermit(reloadUnlocked())

      // Subscribe eagerly so synchronous watch readiness isn't dropped.
      const pendingReloads = yield* PubSub.subscribe(reloads)
      yield* Stream.fromSubscription(pendingReloads).pipe(
        Stream.debounce("100 millis"),
        Stream.runForEach(() =>
          reload().pipe(Effect.catchCause((cause) => Effect.logError("failed to reload config", { cause }))),
        ),
        Effect.forkScoped({ startImmediately: true }),
      )
      yield* bus.subscribe(Credential.Event.Switched).pipe(
        Stream.filterEffect((event) =>
          wellknown.entries().pipe(
            Effect.map((entries) => entries.some((entry) => entry.integrationID === event.data.integrationID)),
            Effect.orElseSucceed(() => false),
          ),
        ),
        Stream.runForEach(() =>
          reload().pipe(Effect.catchCause((cause) => Effect.logError("failed to reload wellknown config", { cause }))),
        ),
        Effect.forkScoped({ startImmediately: true }),
      )
      const wellknownPolling = yield* FiberHandle.make<void, never>()
      const wellknownLoop = Effect.gen(function* () {
        while (wellknown.snapshot().length > 0) {
          yield* Effect.sleep("10 minutes")
          if (!wellknown.snapshot().length) return
          yield* Effect.gen(function* () {
            const changed = yield* wellknown
              .refresh()
              .pipe(
                Effect.catch((error) =>
                  Effect.logWarning("failed to refresh wellknown manifests", { error }).pipe(Effect.as(false)),
                ),
              )
            if (!changed) yield* reload()
          }).pipe(Effect.catchCause((cause) => Effect.logWarning("failed to refresh wellknown config", { cause })))
        }
      })
      const syncWellknownPoll = Effect.suspend(() =>
        wellknown.snapshot().length > 0
          ? FiberHandle.run(wellknownPolling, wellknownLoop, { onlyIfMissing: true })
          : FiberHandle.clear(wellknownPolling),
      )
      yield* bus.subscribe(WellKnown.Event.Updated).pipe(
        Stream.runForEach(() =>
          reload().pipe(
            Effect.catchCause((cause) => Effect.logError("failed to reload wellknown sources", { cause })),
            Effect.andThen(syncWellknownPoll),
          ),
        ),
        Effect.forkScoped({ startImmediately: true }),
      )
      yield* syncWellknownPoll
      yield* reloadLock.withPermit(reconcile(sources))

      const update = Effect.fn("Config.update")(
        function* (patch: Patch) {
          const directory = initial.global ?? AbsolutePath.make(globalService.config)
          if (patch.openchat_skill_remove) {
            if (patch.shell !== undefined || patch.openchat_mcp_add || patch.openchat_mcp_manage || patch.openchat_skill_install || patch.openchat_artifacts !== undefined)
              return yield* Effect.die(new Error("Remove skill separately"))
            const { name, manifest } = patch.openchat_skill_remove
            yield* Effect.tryPromise({
              try: async () => {
                if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 ||
                    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) || manifest.length > 18000 ||
                    !manifest.startsWith("---\nname: " + JSON.stringify(name) + "\ndescription: ") ||
                    !manifest.includes("\ndisable-model-invocation: true\n---\n\n"))
                  throw new Error("Invalid instruction-only skill")
                const base = await nodeFS.realpath(directory)
                const skills = path.join(base, "skills"), target = path.join(skills, name), file = path.join(target, "SKILL.md")
                for (const folder of [skills, target]) {
                  const stat = await nodeFS.lstat(folder)
                  if (!stat.isDirectory() || stat.isSymbolicLink() || await nodeFS.realpath(folder) !== folder)
                    throw new Error("Refusing linked skill directory")
                }
                const names = await nodeFS.readdir(target)
                if (names.length !== 1 || names[0] !== "SKILL.md") throw new Error("Skill contains additional files")
                const stat = await nodeFS.lstat(file)
                if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 72000 ||
                    await nodeFS.readFile(file, "utf8") !== manifest)
                  throw new Error("Skill changed or cannot be safely removed")
                await nodeFS.unlink(file)
                await nodeFS.rmdir(target)
              },
              catch: (cause) => new FSUtil.FileSystemError({ method: "config.update", cause }),
            })
            yield* requestReload
            return
          }
          if (patch.openchat_skill_install) {
            if (patch.shell !== undefined || patch.openchat_mcp_add || patch.openchat_mcp_manage || patch.openchat_artifacts !== undefined)
              return yield* Effect.die(new Error("Install skill separately"))
            const draft = patch.openchat_skill_install
            yield* Effect.tryPromise({
              try: async () => {
                const name = draft.name.trim(), description = draft.description.trim(), instructions = draft.instructions.trim()
                if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 ||
                    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) ||
                    !description || description.length > 500 || /[\r\n\u0000-\u001f]/u.test(description) ||
                    !instructions || instructions.length > 16000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(instructions))
                  throw new Error("Invalid skill draft")
                await nodeFS.mkdir(directory, { recursive: true })
                const base = await nodeFS.realpath(directory)
                const skills = path.join(base, "skills")
                await nodeFS.mkdir(skills, { recursive: true })
                if ((await nodeFS.lstat(skills)).isSymbolicLink() || await nodeFS.realpath(skills) !== skills)
                  throw new Error("Refusing linked skills directory")
                const target = path.join(skills, name)
                // Exclusive directory creation protects existing skills, including links.
                await nodeFS.mkdir(target)
                const manifest = ["---", "name: " + JSON.stringify(name), "description: " + JSON.stringify(description),
                  "disable-model-invocation: true", "---", "", instructions.replace(/\r\n?/g, "\n"), ""].join("\n")
                await nodeFS.writeFile(path.join(target, "SKILL.md"), manifest, { flag: "wx", mode: 0o600 })
              },
              catch: (cause) => new FSUtil.FileSystemError({ method: "config.update", cause }),
            })
            yield* requestReload
            return
          }
          const candidates = ConfigDiscovery.names.map((name) => path.join(directory, name))
          const filepath =
            (yield* Effect.filter(candidates, fs.isFile)).at(-1) ?? path.join(directory, "opencode.jsonc")
          const text = (yield* fs.readFileStringSafe(filepath)) ?? "{}\n"
          const updated = yield* Effect.try({
            try: () => {
              const errors: ParseError[] = []
              const document: unknown = parse(text, errors, { allowTrailingComma: true })
              if (errors.length || !isRecord(document))
                throw new Error("Invalid global configuration; refusing to overwrite")
              const options = { formattingOptions: { tabSize: 2, insertSpaces: true } }
              let next = text
              if (patch.openchat_artifacts !== undefined) {
                if (patch.openchat_mcp_add || patch.openchat_mcp_manage || patch.shell !== undefined) throw new Error("Set artifacts separately")
                if (document.experimental !== undefined && !isRecord(document.experimental)) throw new Error("Invalid experimental config")
                next = applyEdits(next, modify(next, ["experimental", "artifacts"], patch.openchat_artifacts, options))
              }
              if (patch.shell !== undefined)
                next = applyEdits(next, modify(next, ["shell"], patch.shell ?? undefined, options))
              if (patch.openchat_mcp_add) {
                const { name, url } = patch.openchat_mcp_add
                const endpoint = new URL(url)
                if (!/^openchat_[a-z][a-z0-9_]{0,79}$/.test(name) || url.length > 500 || /[{}\s]/u.test(url) ||
                    endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash ||
                    (endpoint.search && endpoint.href !== "https://mcp.supabase.com/mcp?read_only=true"))
                  throw new Error("Invalid disabled remote MCP registration")
                const mcp = document.mcp
                if (mcp !== undefined && !isRecord(mcp)) throw new Error("Invalid existing MCP configuration")
                const servers = mcp?.servers
                if (servers !== undefined && !isRecord(servers)) throw new Error("Invalid existing MCP server configuration")
                if (Object.hasOwn(servers ?? {}, name) ||
                    configs.some((entry) => entry.type === "document" && Object.hasOwn(entry.info.mcp?.servers ?? {}, name)))
                  throw new Error("MCP name already exists; refusing to replace")
                next = applyEdits(next, modify(next, ["mcp", "servers", name], {
                  type: "remote", url, disabled: true, protocol: "auto",
                }, options))
              }
              if (patch.openchat_mcp_manage) {
                if (patch.openchat_mcp_add || patch.shell !== undefined) throw new Error("Manage MCP separately")
                const { name, url, path: expectedPath, disabled, action } = patch.openchat_mcp_manage
                if (expectedPath !== filepath || !/^openchat_[a-z][a-z0-9_]{0,79}$/.test(name))
                  throw new Error("Only the selected global OpenChat configuration can be managed")
                const endpoint = new URL(url)
                if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash ||
                    /[{}\s]/u.test(url) || url.length > 500 ||
                    (endpoint.search && endpoint.href !== "https://mcp.supabase.com/mcp?read_only=true"))
                  throw new Error("Invalid managed remote MCP endpoint")
                const mcp = document.mcp
                const servers = isRecord(mcp) ? mcp.servers : undefined
                const entry = isRecord(servers) && Object.hasOwn(servers, name) ? servers[name] : undefined
                if (!isRecord(entry) || !isDeepStrictEqual(entry, { type: "remote", url, disabled, protocol: "auto" }))
                  throw new Error("MCP configuration changed or is not a simple OpenChat registration")
                if (configs.some((item) => item.type === "document" && item.path !== filepath &&
                    Object.hasOwn(item.info.mcp?.servers ?? {}, name)))
                  throw new Error("MCP is also declared in another configuration")
                if (action === "remove" && !disabled) throw new Error("Disable the saved registration before removing")
                const key = ["mcp", "servers", name]
                next = applyEdits(next, modify(next, action === "remove" ? key : [...key, "disabled"],
                  action === "remove" ? undefined : action === "disable", options))
              }
              return next
            },
            catch: (cause) => new FSUtil.FileSystemError({ method: "config.update", cause }),
          })
          yield* fs.writeWithDirs(filepath, updated.endsWith("\n") ? updated : `${updated}\n`)
          yield* requestReload
        },
        (effect) => updateLock.withPermit(effect),
      )

      return Service.of({
        entries: Effect.fnUntraced(function* () {
          return configs
        }),
        compatibility: () =>
          Effect.all({
            claude: Effect.filter(sources.claude, fs.isDir),
            agents: Effect.filter(sources.agents, fs.isDir),
          }),
        changes: () => Stream.fromPubSub(updates),
        update,
        integration: Effect.fn("Config.integration")(
          function* (integrationID, document) {
            if (!isDeepStrictEqual(integrations.get(integrationID), document)) {
              const previous = integrations.get(integrationID)
              integrations.delete(integrationID)
              if (document) integrations.set(integrationID, document)
              const failed = yield* reloadUnlocked().pipe(
                Effect.provide(context),
                Effect.as(false),
                Effect.catchCause((cause) =>
                  Effect.logError("failed to reload integration config", { integrationID, cause }).pipe(
                    Effect.as(true),
                  ),
                ),
              )
              if (failed) {
                integrations.delete(integrationID)
                if (previous) integrations.set(integrationID, previous)
                // Fail closed with a stripped policies-only document so a failed reload never registers denied providers.
                return document ? ConfigIntegration.result(document, false) : { _tag: "Cleared" as const }
              }
            }
            return integrationResults.get(integrationID) ?? { _tag: "Cleared" as const }
          },
          (effect) => reloadLock.withPermit(effect),
        ),
      })
    }),
  )

export function configured(options?: Options) {
  return makeLocationNode({
    service: Service,
    layer: layer(options),
    deps: [
      Watcher.node,
      Bus.node,
      FSUtil.node,
      Global.node,
      Location.node,
      Credential.node,
      WellKnown.node,
      AppProcess.node,
      App.node,
    ],
  })
}

export const node = configured()
