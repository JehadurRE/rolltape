# One tape, four demos: light/dark × English/Bangla.
# The page reads rt.theme and rt.locale from the Goto URL.
#   node examples/variants/server.mjs
#   rolltape examples/variants/launch.tape

Output examples/variants/out/launch.gif examples/variants/out/launch.png

Set Viewport 960x600
Set Fps 8
Set Padding 40
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom true
Set MaxGifSize 3MB

Variant theme=light,dark locale=en,bn

Goto http://127.0.0.1:4174
Wait "#title"
Click "#new-project"
Type "#project-name" "Acme" 20ms
Caption "One tape, four demos" 1.2s
