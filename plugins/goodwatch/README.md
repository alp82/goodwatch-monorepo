# GoodWatch for Claude

Choose something to watch and keep your GoodWatch progress up to date. This optional plugin adds two workflow skills to the remote GoodWatch MCP connector. It runs no local server and requires no API key or dependency installation.

## Add to Claude

[Open GoodWatch in Claude](https://claude.ai/plugins/id/plugin_01Pw8Teot2dNGu5XnDoGMHT8?via=directory) and choose **Add**. Connect when prompted, sign in with a free GoodWatch account and review access. Choose **Read-only** for recommendations or **Read and change my GoodWatch** to log watches and rate titles.

The plugin includes the GoodWatch connector. If you already connected manually, you can keep using that connection without installing the plugin. Avoid adding the server twice. If your workspace restricts plugins, see [manual setup](https://goodwatch.app/use-with-ai#claude).

- **Watch tonight** finds movies and shows that fit your taste and streaming services.
- **Track watching** logs episodes and ratings with your permission.

## Try it

- “Find three unseen movies under two hours on my saved services. Explain the taste match and where each streams.”
- “What is my next episode, and what else is on my Wishlist?”
- “Find Arrival (2016) and add it to my Wishlist.” Approve the change when asked.

The connector supports catalog discovery, title details, similar titles, cast/crew, personal library, taste, show progress, share lists and saved settings. Write permission also enables watches, ratings, Wishlist and Not interested changes, show status, settings, and share-list creation/editing. Tool availability can be restricted per account. Tools always act as the connected GoodWatch member; they cannot access another member's private library or unlisted lists.

GoodWatch is free. Requests are limited to 60/minute and 1,000/hour per member. Descriptive smarter search allows 20 uncached attempts per UTC day; name lookup has no separate daily quota. Streaming availability can be unknown or change. Share lists contain exactly five titles and require a public handle created on the website; unlisted links are readable by anyone with the link. This integration cannot play video, import history, claim a handle, or delete your account.

Disconnect in [GoodWatch Connected apps](https://goodwatch.app/settings/connected-apps), then remove the connector/plugin from Claude. [Privacy](https://goodwatch.app/privacy) · [Support](https://goodwatch.app/support) · hello@goodwatch.app · [Service status](https://status.goodwatch.app).

## Packaging and maintenance

For a local preview in Claude Code, run `claude --plugin-dir /absolute/path/to/goodwatch`. Open `/mcp` to sign in, then try `/goodwatch:watch-tonight` and `/goodwatch:track-watching`. Keep credentials out of the bundle.

The [public plugin repository](https://github.com/alp82/goodwatch-claude-plugin) is exported from the GoodWatch monorepo. Keep the connector URL at https://goodwatch.app/mcp. For releases, increment the plugin version, validate the export and test both workflows on each intended Claude surface.
