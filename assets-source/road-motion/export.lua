local source=app.open('assets-source/road-motion/verge.aseprite')
assert(source.width==960 and source.height==40 and #source.frames==24 and #source.tags==3 and #source.layers==3)
local pixels=Image(960,960,ColorMode.RGB)
for i,frame in ipairs(source.frames) do
  assert(math.abs(frame.duration-(i<=8 and .18 or .1))<.001)
  local row=Image(source.spec);row:drawSprite(source,i)
  pixels:drawImage(row,Point(0,(i-1)*40))
end
local sheet=Sprite(960,960,ColorMode.RGB)
sheet:newCel(sheet.layers[1],1,pixels)
sheet:saveCopyAs('src/scenery/road-motion/verge.png')
print('20 motifs; 3 editable layers; 24 tagged frames; 48x40 cells; 960x960 RGBA sheet')
sheet:close();source:close()
