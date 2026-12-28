# rolltape examples

Starter gallery — the same tapes `rolltape init --template <name>` writes.
Copy one, point `Goto` at your dev server, then render:

```bash
rolltape init --template mobile
rolltape demo.tape --serve "npm run dev"
```

| Template | Shows |
| --- | --- |
| [`basic.tape`](basic.tape) | Retina scale, caption, click, type, zoom. GIF + MP4 + poster. |
| [`upload.tape`](upload.tape) | `Upload` a fixture into a hidden file input (`sample.txt` sits beside it), then capture the result. |
| [`mock.tape`](mock.tape) | Deterministic `Mock` API stubbing — records offline and in CI. |
| [`mobile.tape`](mobile.tape) | `Set Device iphone-15`, spring camera, title/outro cards, chapters, click/keystroke sound, MP4 + interactive `demo.html` player. |
| [`social.tape`](social.tape) | 9:16 `Set Aspect` + `Set Social true`, MP4 + interactive `demo.html` player. |

Deeper examples with runnable fixture servers live in
[`showcase/`](showcase/), [`device/`](device/), [`formats/`](formats/),
[`upload/`](upload/), [`mock/`](mock/), and [`variants/`](variants/), and [`narrated/`](narrated/) (continuous capture, `Cue`, cue-aligned `Audio`, neutral color scheme).
