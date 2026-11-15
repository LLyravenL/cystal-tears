# Vifam episode 1: isolated candidate embed test

Serve this directory alone, for example:

```sh
python3 -m http.server 4179 --bind 0.0.0.0 --directory experiments/vifam-player
```

This is not part of the Vite public directory or production player configuration.
The candidate URL was exposed in the supplied Gotaku episode page; no media stream
is extracted/proxied, and no catalogue entry is replaced. External embedding
permission, video playback and English subtitles remain unverified.

The frame is created only after the tester clicks Load. It blocks popups and parent
navigation. If the source rejects sandboxing, record that as a failed test. The
frame's load event does not demonstrate that video plays, or even that framing is
permitted. Check the picture/sound, English dialogue subtitles, seeking and
fullscreen manually. Developer tools may reveal frame-ancestors/X-Frame-Options
or network errors. This sandbox cannot read the remote player's DOM.

A sandbox preview origin may be handled differently from the production origin.
A successful test here is therefore not proof the production site will work.
Only episode 1 is tested; no complete 26-episode mapping has been established.
