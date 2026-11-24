local original=app.open('assets-source/ravine/ravine-panorama.aseprite')
local c=original.layers[2]:cel(1)
local source=Image(710,470,ColorMode.RGB); source:drawImage(c.image,c.position)
local s=Sprite(710,150,ColorMode.RGB); s:deleteLayer(s.layers[1])
local groups={
 {name='Large western bank',sx=35,sy=33,w=225,h=58,x=24,y=28},
 {name='High detached bank',sx=401,sy=52,w=110,h=34,x=286,y=14},
 {name='Eastern narrow bank',sx=401,sy=52,w=110,h=34,x=442,y=61},
 {name='Low broken bank',sx=81,sy=49,w=92,h=33,x=592,y=99},
}
for _,g in ipairs(groups) do
 local l=s:newLayer(); l.name=g.name
 local im=Image(g.w,g.h,ColorMode.RGB)
 for y=0,g.h-1 do for x=0,g.w-1 do im:drawPixel(x,y,source:getPixel(g.sx+x,g.sy+y)) end end
 s:newCel(l,1,im,Point(g.x,g.y))
end
s:saveAs('assets-source/redesign/cloud-banks.aseprite');s:close();original:close()
