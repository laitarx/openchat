using System;
using System.Collections;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Threading;

internal static class OpenChat
{
    private static int Main(string[] args)
    {
        try
        {
            var port = 44180;
            var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "OpenChatData");
            for (var i = 0; i < args.Length; i += 2)
            {
                if (i + 1 >= args.Length) throw new ArgumentException("Usage: OpenChat.exe [-Port port] [-DataRoot directory]");
                if (args[i] == "-DataRoot") root = args[i + 1];
                else if (args[i] != "-Port" || !int.TryParse(args[i + 1], out port) || port < 1024 || port > 65535)
                    throw new ArgumentException("Usage: OpenChat.exe [-Port port] [-DataRoot directory]");
            }

            var install = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory).TrimEnd('\\');
            root = Path.GetFullPath(root).TrimEnd('\\');
            if (root.Length <= Path.GetPathRoot(root).Length || root.Equals(install, StringComparison.OrdinalIgnoreCase) ||
                root.StartsWith(install + "\\", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Choose a separate data directory outside the installed application.");

            bool isNew;
            using (var running = new Mutex(true, @"Local\OpenChatPreviewRunning", out isNew))
            {
                if (!isNew) throw new InvalidOperationException("OpenChat is already running. Close its console first.");
                var engine = Path.Combine(install, "openchat-engine.exe");
                if (!File.Exists(engine)) throw new FileNotFoundException("OpenChat engine is missing. Repair the installation.");
                EnsureDirectory(root);
                var start = new ProcessStartInfo(engine, "serve --hostname 127.0.0.1 --port " + port)
                {
                    UseShellExecute = false,
                    WorkingDirectory = EnsureDirectory(Path.Combine(root, "workspace")),
                };
                foreach (DictionaryEntry item in Environment.GetEnvironmentVariables())
                {
                    var name = ((string)item.Key).ToUpperInvariant();
                    if (name.StartsWith("OPENCODE_") || name.StartsWith("VITE_") || name.StartsWith("SENTRY_"))
                        start.EnvironmentVariables.Remove((string)item.Key);
                }
                start.EnvironmentVariables["XDG_CONFIG_HOME"] = EnsureDirectory(Path.Combine(root, "xdg-config"));
                start.EnvironmentVariables["XDG_DATA_HOME"] = EnsureDirectory(Path.Combine(root, "data"));
                start.EnvironmentVariables["XDG_CACHE_HOME"] = EnsureDirectory(Path.Combine(root, "cache"));
                start.EnvironmentVariables["XDG_STATE_HOME"] = EnsureDirectory(Path.Combine(root, "state"));
                start.EnvironmentVariables["OPENCODE_CONFIG_DIR"] = EnsureDirectory(Path.Combine(root, "config"));
                var db = Path.Combine(root, "data", "openchat.db");
                if (File.Exists(db) || Directory.Exists(db))
                {
                    var attr = File.GetAttributes(db);
                    if ((attr & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                        throw new IOException("OpenChat database must be an ordinary file.");
                }
                start.EnvironmentVariables["OPENCODE_DB"] = db;
                var bytes = new byte[24];
                using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
                start.EnvironmentVariables["OPENCODE_PASSWORD"] = Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_');
                Console.WriteLine("OpenChat preview at http://127.0.0.1:" + port);
                Console.WriteLine("Server password: " + start.EnvironmentVariables["OPENCODE_PASSWORD"]);
                Console.WriteLine("Data: " + root);
                Console.WriteLine("Wait for the server to start before opening the address. Press Ctrl+C to stop.");
                Console.CancelKeyPress += (sender, e) => e.Cancel = true;
                using (var child = Process.Start(start))
                {
                    child.WaitForExit();
                    return child.ExitCode;
                }
            }
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }

    private static string EnsureDirectory(string path)
    {
        Directory.CreateDirectory(path);
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("OpenChat data directories cannot be junctions or symlinks: " + path);
        return path;
    }
}
