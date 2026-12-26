# Production formats from one recording: quality, aspect presets, APNG,
# and caption sidecars. Aspects writes -16x9 / -1x1 / -9x16 beside each
# visual output; the primary canvas here is 16:9. Add 1:1,4:3 to Aspects
# for square and classic copies too — each extra canvas re-encodes.
#   node examples/formats/server.mjs
#   rolltape examples/formats/formats.tape
Output examples/formats/formats.gif examples/formats/formats.mp4 examples/formats/formats.webm examples/formats/formats.apng examples/formats/formats.png examples/formats/formats.srt examples/formats/formats.vtt

Set Viewport 1104x680
Set Fps 12
Set Theme dark
Set Padding 48
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom false
Set Scale 1
Set Quality high
Set WebmCodec vp9
Set WebpQuality 82
Set MaxSize 3MB
Set Aspect 16:9
Set Aspects 9:16
Set CaptionStyle lower-third

Goto http://127.0.0.1:4177
Wait "One tape, every format"
Caption "One tape, every format" 1.2s
Sleep 600ms
Caption "GIF, MP4, WebM, APNG, captions" 1.4s
