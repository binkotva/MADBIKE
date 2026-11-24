-- Local forest finish escarpment, reworked from the project's authored/generated
-- forest-schist material (terrain-sources/forest-schist.png). Aseprite pixel
-- resampling, value staging, separate geological planes and hand-shaped clefts.
-- No tiled repeat; the runtime clips this local painting to the forest ledge.
local source=app.open('assets-source/redesign/terrain-sources/forest-schist.png')
local original=Image(source.spec);original:drawSprite(source,1);source:close()
local sprite=Sprite(1168,448,ColorMode.RGB)
local function layer(name,first)
 local l=first and sprite.layers[1] or sprite:newLayer();l.name=name
 return first and sprite.cels[1].image or sprite:newCel(l,1,Image(sprite.spec)).image
end
local planes={layer('01 Lower cold bedding',true),layer('02 Diagonal schist planes'),layer('03 Warm exposed break'),layer('04 Upper moss pockets')}
local function rgb(r,g,b) return app.pixelColor.rgba(math.min(255,math.floor(r)),math.min(255,math.floor(g)),math.min(255,math.floor(b)),255) end
for y=0,447 do for x=0,1167 do
 -- Full-source remap is a single composition. Slight vertical enlargement makes
 -- the slabs read as a cliff face rather than a carpet of short horizontal steps.
 local localX=x-528
 local sy=math.min(original.height-1,math.floor(y*original.height/448))
 local function sample(sx)
  sx=math.max(0,math.min(original.width-2,math.floor(sx)))
  local r,g,b=0,0,0
  for oy=0,1 do for ox=0,1 do
   local p=original:getPixel(sx+ox,math.min(original.height-1,sy+oy))
   r=r+app.pixelColor.rgbaR(p)/4;g=g+app.pixelColor.rgbaG(p)/4;b=b+app.pixelColor.rgbaB(p)/4
  end end
  return r,g,b
 end
 local r,g,b=sample(localX*original.width/640)
 -- The added approach uses another source region. Its join follows an oblique
 -- stepped fracture; the accepted finish pixels to its right stay unchanged.
 local join=558+(y-200)*.18+((math.floor(y/9)%4)-2)*2
 if x<join+8 then
  local wr,wg,wb=sample(600+(x-128)*2.55)
  local t=math.max(0,math.min(1,(x-join+8)/16))
  r=wr*(1-t)+r*t;g=wg*(1-t)+g*t;b=wb*(1-t)+b*t
 end
 -- Restrained foreground light: warm mineral planes, cool seams; no black void.
 r=r*.83+16;g=g*.88+19;b=b*.83+23
 -- Quantized pixel clusters keep the authored export crisp at game scale.
 r=math.floor(r/5)*5;g=math.floor(g/5)*5;b=math.floor(b/5)*5
 local region=(y+localX*.31<110) and 4 or (r>g+9 and r>b+19) and 3 or (y+localX*.18<350) and 2 or 1
 -- Broken left and lower edges meet the quiet cutaway without an asset rectangle.
 local edge=math.min(1,(448-y)/45)
 if edge<1 then local v=math.floor(edge*4)/4;r=35+(r-35)*v;g=31+(g-31)*v;b=36+(b-36)*v end
 planes[region]:drawPixel(x,y,rgb(r,g,b))
end end
local clefts=layer('05 Authored broken seams and roots')
local function pixel(x,y,c) if x>=0 and x<1168 and y>=0 and y<448 then clefts:drawPixel(x+528,y,c) end end
local function line(points,c)
 for i=2,#points do local a,b=points[i-1],points[i];local n=math.max(math.abs(b[1]-a[1]),math.abs(b[2]-a[2]))
 for j=0,n do pixel(math.floor(a[1]+(b[1]-a[1])*j/n),math.floor(a[2]+(b[2]-a[2])*j/n),c) end end
end
-- Irregular small forked joints extend the parent cracks into selected beds.
local shade=rgb(48,55,64);local lip=rgb(112,111,99)
for _,p in ipairs({{{119,160},{125,171},{123,181},{130,187}},{{161,165},{158,177},{164,185},{161,197}},{{206,147},{209,157},{205,168},{211,177}},{{242,128},{246,139},{242,148},{248,158}},{{279,114},{275,125},{280,139},{277,150}},{{317,91},{321,101},{316,111},{324,121}},{{358,71},{353,82},{357,91},{354,101}}}) do
 line(p,shade)
 local a=p[2];line({{a[1],a[2]},{a[1]+7,a[2]-3},{a[1]+11,a[2]-2}},lip)
end
sprite:saveAs('assets-source/redesign/forest-cliff.aseprite')
sprite:close()
