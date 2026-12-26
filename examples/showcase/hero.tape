# README hero. Glide, click, type, then a modest zoom that keeps the title in frame.
Output assets/hero-demo.gif assets/hero-demo.png

Set Viewport 1104x680
Set Fps 15
Set Theme dark
Set Padding 48
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom false
Set ZoomScale 1.16
Set Scale 2
Set CaptionStyle lower-third
Set MaxGifSize 2.4MB
Set Watermark true
Set Background linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)

Goto http://127.0.0.1:4173
Wait "[data-fonts=ready]"
Hover "#new-project"
Click "#new-project"
Type "#project-name" "Solstice" 46ms
Sleep 280ms
Highlight "#chart" 1s
Zoom "#stage" 1.16 1s
Caption "The chart follows the name" 2.15s
