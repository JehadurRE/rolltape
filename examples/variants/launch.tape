# One tape, four demos: light/dark × English/Bangla.
# The page reads rt.theme and rt.locale from the Goto URL.
#   node examples/variants/server.mjs
#   rolltape examples/variants/launch.tape
# Posters are launch-<theme>-<locale>.png. The README gallery uses those frames.

Output assets/variants/launch.png

Set Viewport 960x500
Set Fps 8
Set Padding 44
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom false
Set Scale 2
Set Watermark true
Set CaptionStyle lower-third

Variant theme=light,dark locale=en,bn

Goto http://127.0.0.1:4174
Wait "[data-fonts=ready]"
Wait "#title"
Click "#new-project"
Type "#project-name" "Acme" 28ms
Caption "One tape, four demos" 1.8s
