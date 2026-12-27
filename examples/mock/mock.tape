# Mock stubs the convert API before navigation, so this records the same
# way offline and in CI. Fixtures must never contain real tokens.
#   node examples/mock/server.mjs
#   rolltape examples/mock/mock.tape
Output examples/mock/mock.gif examples/mock/mock.png examples/mock/mock.vtt

Set Viewport 960x600
Set Fps 12
Set Theme dark
Set Padding 48
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom false
Set Scale 1
Set CaptionStyle lower-third

Mock POST "**/api/convert/**" 200 fixtures/convert.json delay=250ms
Mock * "**/analytics/**" 204

Goto http://127.0.0.1:4176
Wait "Convert API demo"
Caption "The API is stubbed by the tape" 1s
Click "#convert"
Wait "converted by the fixture"
Caption "Deterministic, offline, in CI" 1.4s
