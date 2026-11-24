local source=app.open('assets-source/ravine/cedar-trail.aseprite')
local composite=Image(1024,456,ColorMode.RGB)
for _,l in ipairs(source.layers) do local c=l:cel(1); composite:drawImage(c.image,c.position) end
local s=Sprite(1024,128,ColorMode.RGB); local l=s.layers[1];l.name='Weathered lower edge - open valley cutaway'
local points={{0,66},{42,70},{70,82},{97,83},{122,101},{156,105},{191,94},{212,97},{243,80},{278,76},{301,59},{346,63},{381,74},{422,71},{449,85},{482,89},{516,108},{540,105},{561,88},{589,86},{621,72},{650,68},{688,76},{713,70},{741,51},{780,55},{812,68},{851,65},{882,84},{907,88},{931,77},{961,73},{984,62},{1024,66}}
local im=Image(1024,128,ColorMode.RGB)
local i=1
for x=0,1023 do
 while x>points[i+1][1] do i=i+1 end
 local a,b=points[i],points[i+1];local depth=math.floor(a[2]+(b[2]-a[2])*(x-a[1])/(b[1]-a[1]))
 for y=0,depth do im:drawPixel(x,y,composite:getPixel(x,40+y)) end
end
s:newCel(l,1,im,Point(0,0));s:saveAs('assets-source/redesign/trail-cutaway.aseprite');s:close();source:close()
-- Named cluster correction: taper the cropped low cloud so no rectangular edge survives.
local clouds=app.open('assets-source/redesign/cloud-banks.aseprite')
local cel=clouds.layers[4]:cel(1);local image=cel.image
local outline={{0,20},{12,16},{19,11},{34,9},{42,0},{53,8},{67,6},{74,13},{91,17},{84,24},{64,27},{55,32},{44,28},{20,30},{11,24}}
local function inside(x,y)
 local hit=false;local j=#outline
 for i=1,#outline do
  local a,b=outline[i],outline[j]
  if (a[2]>y)~=(b[2]>y) and x<(b[1]-a[1])*(y-a[2])/(b[2]-a[2])+a[1] then hit=not hit end
  j=i
 end
 return hit
end
for y=0,image.height-1 do for x=0,image.width-1 do
 local edge=math.min(x,image.width-1-x,y,image.height-1-y)
 if not inside(x,y) or (edge<5 and (x*7+y*11)%6>=edge) then image:drawPixel(x,y,0) end
end end
clouds:saveAs('assets-source/redesign/cloud-banks.aseprite');clouds:close()
