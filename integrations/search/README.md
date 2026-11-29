# OpenChat Search (experimental)

Use a user-controlled SearXNG instance with its JSON search API enabled, on loopback on the same machine as OpenCode. Set the port (default 8080) in the sample configuration. Install the Python MCP SDK in a virtual environment, merge the sample MCP entry with existing configuration and enable only after review. Keep permissions enabled. Official setup: https://docs.searxng.org/dev/search_api.html and https://docs.searxng.org/admin/settings/settings_search.html . Add json to search.formats in SearXNG settings, without disabling its other protections.

The tool performs real searches through SearXNG and returns source URLs, titles and bounded snippets, filtered for duplicate and invalid links. Search engines receive the query; do not include secrets. The bridge never fetches arbitrary result URLs, follows redirects or uses a public proxy. Search results are untrusted and may be wrong. It does not retrieve full pages, build a research report autonomously, or guarantee access to engines. No subscription to the bridge, but upstream engines can impose access limits.

Run `python -m unittest -v test_search` with dependencies installed. Tests exercise HTTP on a local fixture, parameter encoding, filtering, invalid input, and redirect refusal. A live SearXNG instance still needs to be tested.
