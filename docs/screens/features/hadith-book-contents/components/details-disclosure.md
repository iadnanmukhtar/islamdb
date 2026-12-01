# Book details disclosure

Book details is a native summary beside Start reading. It starts closed on a new visit. Click, Enter or Space opens the book’s metadata in place. Activating it again closes the panel. Start reading is a separate link and remains available in both states.

On the final Bukhari build, Functional QA held all script requests, focused Book details, and pressed Space. The server-rendered panel opened on that first press. After scripts loaded, it stayed open and reported its expanded state. Enter closed it and Start reading still linked to `/bukhari/1/1`. Bukhari and Islamic History tests also opened the panel, followed a section and used Back to recover the expanded panel.

[Panel contents](book-metadata.md) · [Keyboard, delayed hydration and Back tests](../../../../../client/tests/book-browsing.spec.ts)
