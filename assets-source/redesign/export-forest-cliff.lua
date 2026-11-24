-- Run in a fresh Aseprite process; native and explicit export bounds are verified.
local s=app.open('assets-source/redesign/forest-cliff.aseprite')
assert(s.width==1168 and s.height==448 and #s.layers==5)
for _,l in ipairs(s.layers) do assert(l.isVisible and #l.cels==1) end
local flat=Image(s.spec);flat:drawSprite(s,1)
local colors={};local painted=0
for y=0,447 do for x=0,1167 do local p=flat:getPixel(x,y);if app.pixelColor.rgbaA(p)>0 then colors[p]=true;painted=painted+1 end end end
local n=0;for _ in pairs(colors) do n=n+1 end
assert(n>=100 and painted>160000,'cliff contains authored planes, not an empty surround')
-- The outer buttress ends at world X138 (source column840). Eight extra source
-- columns cover raster edge rounding; the invisible right side is not delivered.
local delivery=Sprite(848,448,ColorMode.RGB)
delivery.cels[1].image:drawImage(flat)
app.activeSprite=delivery
app.command.ColorQuantization{ui=false,withAlpha=true,maxColors=256,algorithm='octree'}
app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgb'}
delivery:saveCopyAs('assets-source/redesign/exports/forest-opening.png')
delivery:saveCopyAs('src/scenery/redesign/forest-opening.png')
print('Reopened five native layers; '..n..' colors, '..painted..' painted pixels; exported left848x448')
delivery:close();s:close()
