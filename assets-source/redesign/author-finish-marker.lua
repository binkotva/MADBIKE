-- Taller native finish marker, retaining the original eight-frame cloth animation.
local pc=app.pixelColor
for _,name in ipairs({'forest','canyon','alpine'}) do
 local old=app.open('assets-source/pixel-art/outputs/mad-bike-pixel-v5/sources/effects/finish-'..name..'.aseprite')
 local s=Sprite(160,288,ColorMode.RGB)
 local outline=s.layers[1];outline.name='Charcoal silhouette behind cloth and pole'
 local pole=s:newLayer();pole.name='Tall grounded post and stone socket'
 local cloth=s:newLayer();cloth.name='Original animated checks enlarged at native pixels'
 for f=1,8 do
  if f>1 then s:newEmptyFrame() end;s.frames[f].duration=.1
  local source=Image(old.spec);source:drawSprite(old,f)
  local flag=Image(s.spec);local structure=Image(s.spec)
  local dark=pc.rgba(30,38,43,255);local light=pc.rgba(233,226,193,255)
  local function rect(x,y,w,h,c) for yy=y,y+h-1 do for xx=x,x+w-1 do structure:drawPixel(xx,yy,c) end end end
  rect(28,9,9,268,dark);rect(30,10,3,263,light);rect(33,10,2,263,pc.rgba(113,126,125,255))
  rect(27,7,11,8,dark);rect(29,8,7,5,light)
  local stone=name=='canyon' and pc.rgba(126,100,72,255) or name=='alpine' and pc.rgba(130,155,168,255) or pc.rgba(105,117,103,255)
  for y=270,282 do local half=10+math.floor((y-270)*.65);rect(32-half,y,half*2+1,1,dark) end
  for y=272,278 do local half=8+math.floor((y-270)*.65);rect(32-half,y,half*2+1,1,stone) end
  rect(23,270,18,2,light)
  -- Cloth begins at its original mast join; double the checks, not the full canvas.
  for y=9,54 do for x=25,83 do
   local c=source:getPixel(x,y)
   if pc.rgbaA(c)>0 then
    for dy=0,1 do for dx=0,1 do flag:drawPixel(35+(x-25)*2+dx,12+(y-9)*2+dy,c) end end
   end
  end end
  local mask=Image(s.spec);mask:drawImage(structure);mask:drawImage(flag)
  local edge=Image(s.spec)
  for y=3,285 do for x=3,156 do
   if pc.rgbaA(mask:getPixel(x,y))==0 then
    local near=false
    for dy=-2,2 do for dx=-2,2 do if dx*dx+dy*dy<=5 and pc.rgbaA(mask:getPixel(x+dx,y+dy))>0 then near=true end end end
    if near then edge:drawPixel(x,y,dark) end
   end
  end end
  s:newCel(outline,f,edge,Point(0,0));s:newCel(pole,f,structure,Point(0,0));s:newCel(cloth,f,flag,Point(0,0))
 end
 local tag=s:newTag(1,8);tag.name='Finish cloth - 100ms loop'
 s:saveAs('assets-source/redesign/finish-'..name..'.aseprite');s:close();old:close()
end
