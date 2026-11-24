local s=app.open('assets-source/pixel-art/outputs/mad-bike-pixel-v5/sources/effects/finish-forest.aseprite')
assert(s.width==96 and s.height==128 and #s.frames==8 and #s.layers==2)
local originals={s.layers[1],s.layers[2]}
local outline=s:newLayer(); outline.name='Silhouette contrast - two pixel charcoal'; outline.stackIndex=1
for f=1,8 do
 local mask=Image(s.spec)
 for _,layer in ipairs(originals) do local cel=layer:cel(f); mask:drawImage(cel.image,cel.position) end
 local ink=Image(s.spec)
 for y=0,s.height-1 do for x=0,s.width-1 do
  if app.pixelColor.rgbaA(mask:getPixel(x,y))==0 then
   local adjacent=false
   for dy=-2,2 do for dx=-2,2 do
    local xx,yy=x+dx,y+dy
    if dx*dx+dy*dy<=5 and xx>=0 and xx<s.width and yy>=0 and yy<s.height and app.pixelColor.rgbaA(mask:getPixel(xx,yy))>128 then adjacent=true end
   end end
   if adjacent then ink:drawPixel(x,y,app.pixelColor.rgba(25,38,44,255)) end
  end
 end end
 s:newCel(outline,f,ink,Point(0,0))
end
s:saveAs('assets-source/redesign/finish-forest.aseprite')
print('AUTHORED',s.width,s.height,#s.frames,#s.layers)
