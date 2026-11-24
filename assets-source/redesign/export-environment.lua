local s=app.open('assets-source/redesign/trail-cutaway.aseprite')
assert(s.width==1024 and s.height==128 and #s.layers==1)
local cel=s.layers[1]:cel(1);local depth={}
for x=0,1023 do
 local last=0
 for y=0,127 do if app.pixelColor.rgbaA(cel.image:getPixel(x,y))>0 then last=y end end
 depth[#depth+1]=last
end
local f=io.open('assets-source/redesign/exports/terrain-depth.json','w');f:write(json.encode(depth));f:close()
s:saveCopyAs('assets-source/redesign/exports/trail-cutaway.png');s:close()
local c=app.open('assets-source/redesign/cloud-banks.aseprite');assert(#c.layers==4)
c:saveCopyAs('assets-source/redesign/exports/forest-clouds.webp');c:close()
