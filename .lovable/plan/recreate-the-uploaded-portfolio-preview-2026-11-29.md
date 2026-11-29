# Recreate the uploaded portfolio preview

## User-facing changes

- Replace the blank home page with the portfolio from `see-it-now-updated_7.zip`.
- Preserve the original content, dark/cyan visual style, navigation, project carousel, case studies, recorded demos, contact links, and chat/voice launchers.
- Keep the existing n8n and Vapi connections intact, but do not send external chat messages or start a real voice call during verification.
- Keep this as a preview only; do not deploy it publicly.

## Technical approach

- Use the current TanStack Start app and its pinned framework versions; add only missing browser-side packages required by the imported chat and voice widgets.
- Move the source page, project data, and site components into the existing app, and use Lovable asset pointers for the supplied media and available profile photo.
- Set app-specific metadata on `/`, update the shared default metadata, and keep the existing router and server boundary untouched.
- Verify homepage rendering, desktop/mobile layout, project navigation and case-study dialog, video dialog, assets, and the two widgets' local open states; record external calls as untested.