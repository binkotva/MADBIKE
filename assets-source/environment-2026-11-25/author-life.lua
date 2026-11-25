local root='assets-source/environment-2026-11-25/'
local pc=app.pixelColor
local function rgb(r,g,b,a) return pc.rgba(r,g,b,a or 255) end
local s=Sprite(128,16,ColorMode.RGB)
local names={'Distant snow grain','Near tumbling snow','Dry maple leaf','Sunlit mineral dust','Cooling ash','Evening midge','Mountain bird','Coastal gull'}
s.layers[1].name=names[1]
for i=2,8 do local l=s:newLayer();l.name=names[i] end
for f=2,8 do s:newEmptyFrame() end
for f=1,8 do
 s.frames[f].duration=.125
 for kind=0,7 do
  local layer=s.layers[kind+1]
  local im=Image(16,16,ColorMode.RGB)
  local function dot(x,y,c) if x>=0 and x<16 and y>=0 and y<16 then im:drawPixel(x,y,c) end end
  local function line(x0,y0,x1,y1,c)
   local n=math.max(math.abs(x1-x0),math.abs(y1-y0))
   for i=0,n do local t=n==0 and 0 or i/n;dot(math.floor(x0+(x1-x0)*t+.5),math.floor(y0+(y1-y0)*t+.5),c) end
  end
  if kind==0 then dot(8,8,rgb(201,224,237));if f==3 or f==4 then dot(9,8,rgb(154,190,218,145)) end
  elseif kind==1 then
   dot(7,7,rgb(242,246,238));dot(8,7,rgb(242,246,238));dot(7,8,rgb(218,235,238));dot(8,8,rgb(190,217,235));if f%3~=0 then dot(9,8,rgb(161,198,225,185)) end
  elseif kind==2 then
   local shapes={{{6,7},{7,6},{8,7},{9,6},{10,7},{9,8},{8,9},{7,8}},{{7,6},{8,7},{9,7},{9,8},{8,9},{7,8}},{{8,6},{8,7},{8,8},{8,9}},{{7,6},{8,7},{9,8},{8,9},{7,8},{7,7}}}
   local shape=shapes[(f-1)%4+1]
   for i,p in ipairs(shape) do dot(p[1],p[2],i%3==0 and rgb(242,180,65) or rgb(190,101,37)) end
   dot(8,8,rgb(118,70,39));dot(9,10,rgb(135,83,42))
  elseif kind==3 then dot(8,8,rgb(215,177,119,215));if f%4<2 then dot(9,8,rgb(245,213,162,140)) end
  elseif kind==4 then dot(8,8,rgb(145,134,139,220));if f%4==2 then dot(8,9,rgb(82,75,88,170)) end
  elseif kind==5 then
   local c=(f==3 or f==4) and rgb(246,225,145) or rgb(198,194,145,185)
   if type(c)~='number' then c=rgb(246,225,145) end
   dot(8,8,c);if f%2==0 then dot(7,7,rgb(211,223,181,100));dot(9,7,rgb(211,223,181,100)) end
  else
   local dark=kind==6 and rgb(39,61,77) or rgb(85,109,121)
   local light=kind==6 and rgb(73,94,107) or rgb(229,232,215)
   local ys={3,5,7,9,11,9,7,5}
   local tip=ys[f]
   local outer=kind==6 and 3 or 1
   line(7,8,outer,tip,dark);line(8,8,15-outer,tip,dark)
   line(7,7,outer+1,tip,light);line(8,7,14-outer,tip,light)
   dot(7,8,dark);dot(8,8,dark);dot(8,9,dark);dot(9,7,dark)
  end
  local old=layer:cel(f);if old then s:deleteCel(old) end
  s:newCel(layer,f,im,Point(kind*16,0))
 end
end
local tag=s:newTag(1,8);tag.name='ambient-cycle';tag.aniDir=AniDir.FORWARD
s:saveAs(root..'ambient-life.aseprite');s:close()
