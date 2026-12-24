# Social media and articles: approved drawings

Approved by the founder on 23 December 2026. Open the files in a browser. They fix the layout, order and words; build them with Harvest's shared parts (`src/components/builder/`, `src/components/cards/`, the shared form look and date field), not by copying this HTML. The functions behind the screens are listed in `docs/design/social-blog.md`.

- `social-*.html`: planner, new post and automatic message on the phone
- `articles-*.html`: writing an article, the Publish drawer and what visitors read
- `planner-desktop-light.html`, `new-post-desktop-dark.html`: the computer

Rules from the founder:

1. **Real network logos** everywhere a network is named: `PlatformLogo` with `colored`. Never a letter or a made-up mark. On an account picture the logo sits in a small round badge that leaves the initials readable.
2. **Articles also go to WordPress and Wix.** The Publish drawer has one row per connected website, with its logo and a switch, and a row with "Connect" for WordPress and Wix when they are not connected yet. The server is there: `docs/acceptance/external-blog.md`. Real publishing stays off.
3. **Every network can have its own version of a post**, with its own text, pictures and options, and **threads** where the network supports them. The drawing of New post does not show this; it is part of the first version, on the phone and the computer.
4. **No childish pictures.** See `../communities/README.md`.
