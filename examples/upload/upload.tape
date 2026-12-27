# Upload into a hidden <input type=file>. Paths are relative to this tape.
#   node examples/upload/server.mjs
#   rolltape examples/upload/upload.tape
Output examples/upload/upload.gif examples/upload/upload.png examples/upload/upload.srt

Set Viewport 960x600
Set Fps 12
Set Theme dark
Set Padding 48
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom false
Set Scale 1
Set CaptionStyle lower-third

Goto http://127.0.0.1:4175
Wait "DocConvert"
Caption "Pick a document" 1s
Upload "#file-input" sample.txt
Wait "Ready to convert"
Caption "The hidden input has the file" 1.4s
