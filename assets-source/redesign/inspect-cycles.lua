local root='assets-source/redesign/'
local names={'canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}
local sheet=Sprite(64*16,64*8,ColorMode.RGB)
local layer=sheet.layers[1];layer.name='Native cycle contact sheet'
local image=Image(sheet.width,sheet.height,ColorMode.RGB)
image:clear(app.pixelColor.rgba(38,54,67,255))
for row,name in ipairs(names) do
 local s=app.open(root..'environments/'..name..'-motion.aseprite')
 for frame=1,16 do image:drawSprite(s,frame,Point((frame-1)*64,(row-1)*64)) end
 s:close()
end
sheet:newCel(layer,1,image,Point(0,0))
sheet:saveCopyAs(root..'exports/chapter-cycles-review.png')
sheet:close()
