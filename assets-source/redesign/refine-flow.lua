local s=app.open('assets-source/redesign/whitewater-flow.aseprite')
local base=s.layers[1]
local flow=s.layers[3]
for f=1,16 do
 local b=base:cel(f); local mask=Image(160,100,ColorMode.RGB); mask:drawImage(b.image,b.position)
 local im=Image(160,100,ColorMode.RGB)
 for channel=0,3 do for y=0,99 do
  for x=channel*40,(channel+1)*40-1 do
   if app.pixelColor.rgbaA(mask:getPixel(x,y))>100 then
    local phase=(y-(f-1)*5+channel*7)%29
    if phase<7 and x%3~=0 then
     im:drawPixel(x,y,Color{r=204,g=229,b=229,a=phase<3 and 210 or 150}.rgbaPixel)
    end
   end
  end
 end end
 flow:cel(f).image=im
end
s:saveAs('assets-source/redesign/whitewater-flow.aseprite'); s:close()
