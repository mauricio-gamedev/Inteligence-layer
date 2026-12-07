# Using Intelligence Layer with ChatGPT Free

## Why Free Mode exists

OpenAI's current Help Center says personal ChatGPT Free accounts cannot create or publish new GPTs, and custom MCP server connections are available to Business and Enterprise/Edu workspaces. ChatGPT Projects are available on Free and support project instructions and reference files.

Free Mode uses a Project instruction pack plus a playbook. It requires no subscription, OpenAI API key, external model, custom MCP connection, or paid hosting. It is a process/context layer, not an executable plugin: it cannot force calls to external services or add tools unavailable to the account.

## Setup on the ChatGPT mobile app

1. Open the ChatGPT sidebar and create a Project named Intelligence Layer.
2. Open Project settings and locate its custom instructions.
3. Copy all content from chatgpt-project/PROJECT_INSTRUCTIONS.md into the Project instructions field.
4. Upload chatgpt-project/INTELLIGENCE_LAYER_PLAYBOOK.md as a Project file.
5. Start substantial development chats inside this Project so its instructions and playbook are in context.

If the mobile app does not expose the Project instruction editor, open ChatGPT in a mobile browser and use Project settings there. Do not try to create a custom GPT; personal Free accounts cannot create new GPTs.

## Daily use

Start a substantial task with: Apply the Intelligence Layer workflow. Inspect the repository first, formalize my requirements, map the implementation plan to them, make the smallest safe change, run the available tests, inspect the final diff, and report evidence and remaining risks. Do not claim completion without verification.

Use the GitHub app if available in the account. Otherwise provide the repository URL or upload relevant files and ask the assistant to state exactly what it can access.

## Limits
- Project instructions are persistent context, not an executable plugin.
- The assistant can still make mistakes; this process reduces risk but does not guarantee correctness.
- ChatGPT Free file-upload and model/tool limits still apply.
- No OpenAI API key is needed.
- Never paste secrets or upload .env/credential files.

## Optional remote MCP mode

The repository also contains a remote MCP server for compatible clients. Cloudflare Workers Free currently includes 100,000 requests/day and 10 ms CPU time per request, subject to plan limits. The MCP tools make no paid model calls by default. Deploying the endpoint does not unlock custom MCP connections in a personal ChatGPT Free account.
