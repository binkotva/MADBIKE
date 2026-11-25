local s=app.open('assets-source/environment-2026-11-25/ambient-life.aseprite')
assert(s.width==128 and s.height==16 and #s.layers==8 and #s.frames==8)
local sheet=Sprite(128,128,ColorMode.RGB)
for f=1,8 do
 assert(math.abs(s.frames[f].duration-.125)<.001)
 local im=Image(s.spec);im:drawSprite(s,f)
 local l=sheet:newLayer();l.name='Frame '..f
 sheet:newCel(l,1,im,Point(0,(f-1)*16))
end
sheet:saveCopyAs('src/scenery/environment-2026-11-25/ambient-life.png')
print('ambient-life: 128x16; 8 layers; 8 frames; 125ms; sheet128x128; centered pivot8,8')
sheet:close();s:close()
