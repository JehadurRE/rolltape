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

Goto http://localhost:3000
Wait "Upload"
Caption "Pick a document" 1s
# sample.txt sits beside this tape (rolltape init wrote it).
# Paths are relative to the tape; hidden file inputs work too.
Upload "#file-input" sample.txt
Wait "Ready"
Caption "The hidden input has the file" 1.6s
Click "Convert"
Wait "Done"
Caption "Converted, end to end" 1.6s
