-- Native Aseprite cel authoring. Original rig pixels are transformed, never repainted.
local root='assets-source/redesign/'
local original=app.open('assets-source/pixel-art/outputs/mad-bike-pixel-v5/sources/rig/classic.aseprite')
local source={}
for _,l in ipairs(original.layers) do
 local c=l:cel(1); local im=Image(original.width,original.height,ColorMode.RGB)
 im:drawImage(c.image,c.position); source[l.name]=im
end
local poses={
 {name='neutral',hipX=137,hipY=122,torso=0,head=0,duration=160},
 {name='drive',hipX=133,hipY=124,torso=.11,head=-.02,duration=160},
 {name='brake',hipX=145,hipY=124,torso=-.06,head=.03,duration=160},
 {name='climb',hipX=145,hipY=117,torso=.15,head=-.05,duration=160},
 {name='descent',hipX=127,hipY=121,torso=-.12,head=.05,duration=160},
 {name='release',hipX=133,hipY=113,torso=-.04,head=-.02,duration=90},
 {name='flight',hipX=131,hipY=115,torso=-.09,head=.03,duration=160},
 {name='landing',hipX=143,hipY=133,torso=.18,head=.07,duration=100},
 {name='recovery',hipX=136,hipY=119,torso=.03,head=-.03,duration=180},
 {name='crash',hipX=149,hipY=126,torso=.33,head=.16,duration=160},
}
local names={'rear-wheel','front-wheel','shock','swingarm','chassis','fork','handlebar','thigh','shin','torso','upper-arm','forearm','helmet'}
local anchors={torso={137,122,164,79},['upper-arm']={164,79,190,104},forearm={190,104,242,103},thigh={137,122,181,136},shin={181,136,174,190}}
local function joint(ax,ay,bx,by,l1,l2,side)
 local d=math.max(.001,math.sqrt((bx-ax)^2+(by-ay)^2))
 local along=math.min(l1,math.max(-l1,(l1*l1-l2*l2+d*d)/(2*d)))
 local across=math.sqrt(math.max(0,l1*l1-along*along))*side
 return ax+((bx-ax)*along-(by-ay)*across)/d,ay+((by-ay)*along+(bx-ax)*across)/d
end
local function transform(im,ax,ay,bx,by,tx,ty,ux,uy)
 local sourceAngle=math.atan(by-ay,bx-ax)
 local angle=math.atan(uy-ty,ux-tx)-sourceAngle
 local scale=math.sqrt((ux-tx)^2+(uy-ty)^2)/math.sqrt((bx-ax)^2+(by-ay)^2)
 local co,si=math.cos(angle),math.sin(angle)
 local out=Image(371,265,ColorMode.RGB)
 for y=0,264 do for x=0,370 do
  local dx,dy=(x-tx)/scale,(y-ty)/scale
  local sx,sy=math.floor(ax+dx*co+dy*si+.5),math.floor(ay-dx*si+dy*co+.5)
  if sx>=0 and sx<371 and sy>=0 and sy<265 then out:drawPixel(x,y,im:getPixel(sx,sy)) end
 end end
 return out
end
local sprite=Sprite(371,265,ColorMode.RGB)
sprite:deleteLayer(sprite.layers[1])
local layers={}
for _,name in ipairs(names) do local l=sprite:newLayer(); l.name=name; layers[name]=l end
for i,p in ipairs(poses) do
 if i>1 then sprite:newEmptyFrame() end
 sprite.frames[i].duration=p.duration/1000
 local t=math.atan(-43,27)+p.torso
 local sx,sy=p.hipX+math.cos(t)*math.sqrt(27^2+43^2),p.hipY+math.sin(t)*math.sqrt(27^2+43^2)
 local kx,ky=joint(p.hipX,p.hipY,174,190,math.sqrt(44^2+14^2),math.sqrt(7^2+54^2),-1)
 local ex,ey=joint(sx,sy,242,103,math.sqrt(26^2+25^2),math.sqrt(52^2+1),1)
 local targets={torso={p.hipX,p.hipY,sx,sy},['upper-arm']={sx,sy,ex,ey},forearm={ex,ey,242,103},thigh={p.hipX,p.hipY,kx,ky},shin={kx,ky,174,190}}
 local nx=p.hipX+29*math.cos(p.torso)+52*math.sin(p.torso)
 local ny=p.hipY+29*math.sin(p.torso)-52*math.cos(p.torso)
 for _,name in ipairs(names) do
  local im=source[name]
  if targets[name] then
   local a,b=anchors[name],targets[name]
   im=transform(im,a[1],a[2],a[3],a[4],b[1],b[2],b[3],b[4])
  elseif name=='helmet' then im=transform(im,166,70,176,70,nx,ny,nx+10*math.cos(p.head),ny+10*math.sin(p.head)) end
  local cel=sprite:newCel(layers[name],i,im,Point(0,0))
  if name=='torso' then cel.data=json.encode(p) end
 end
 local tag=sprite:newTag(i,i); tag.name=p.name
end
sprite:saveAs(root..'rider-motion.aseprite')
sprite:close(); original:close()
-- Preserve the 16 original waterfall cels and paint stronger descending streaks
-- into a separate native layer, so the original foam remains independently editable.
local water=app.open('assets-source/ravine/whitewater.aseprite')
local flow=water:newLayer(); flow.name='Continuous descending highlights - upper to lower fall'
for f=1,16 do
 local im=Image(160,100,ColorMode.RGB)
 for channel=0,3 do
  for lane=0,2 do
   local x=channel*40+14+lane*3+(channel%2)*2
   for y=1,88 do
    local phase=(y-(f-1)*5+lane*11+channel*7)%29
    if phase<8 then
     local bend=math.floor(math.sin((y+channel*17)/21)*2)
     im:drawPixel(x+bend,y,Color{r=173,g=209,b=214,a=175}.rgbaPixel)
     if phase<4 then im:drawPixel(x+bend+1,y,Color{r=221,g=235,b=219,a=195}.rgbaPixel) end
    end
   end
  end
 end
 water:newCel(flow,f,im,Point(0,0))
end
water:saveAs(root..'whitewater-flow.aseprite'); water:close()
