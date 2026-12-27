Output demo.gif demo.mp4 demo.png

Set Width 1280
Set Height 800
Set Fps 24
Set Theme dark
Set Padding 72
Set WindowFrame macos
Set Cursor smooth
Set Scale 2
Set CaptionStyle lower-third

# Mock stubs the API before navigation: the same demo records
# offline and in CI. Fixtures must never contain real tokens.
Mock POST "**/api/convert/**" 200 '{"ok":true,"result":"converted by the fixture"}' delay=250ms
Mock * "**/analytics/**" 204

Goto http://localhost:3000
Wait "Convert"
Caption "The API is stubbed by the tape" 1.2s
Click "#convert"
Wait "converted by the fixture"
Caption "Deterministic, offline, in CI" 1.6s
