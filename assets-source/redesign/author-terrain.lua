-- Authored, world-repeatable material planes. No detached lower silhouette.
-- Native layers retain material, light-facing ledges, shadow facets and grain.
local root='assets-source/redesign/terrain/'
local W,H=1536,768
local pc=app.pixelColor
local rockSprite=app.open('assets-source/ravine/cedar-trail.aseprite')
local rock=Image(rockSprite.spec);rock:drawSprite(rockSprite,1)
local themes={
 {'forest',{76,84,67},{47,58,53},'soil'},
 {'canyon',{153,104,65},{99,65,51},'strata'},
 {'alpine',{108,125,141},{30,47,65},'slate',{contrast=1.65,ledgeOpacity=110,seamOpacity=180}},
 {'coast',{109,111,98},{66,76,74},'slate'},
 {'quarry',{133,128,108},{83,86,80},'quarried'},
 {'volcanic',{76,73,78},{46,47,55},'basalt'},
 {'autumn',{121,98,64},{74,66,49},'soil'},
 {'glacier',{114,147,161},{70,98,117},'ice'},
 {'dawn',{133,122,108},{82,84,91},'slate'},
}
local function hash(x,y,seed)
 local value=math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453123
 return value-math.floor(value)
end
local function color(c,a) return pc.rgba(c[1],c[2],c[3],a or 255) end
local function polygon(im,points,c)
 local minY,maxY=H*2,-H*2
 for _,p in ipairs(points) do minY=math.min(minY,p[2]);maxY=math.max(maxY,p[2]) end
 for y=math.floor(minY),math.ceil(maxY) do
  local xs={}
  for i,a in ipairs(points) do local b=points[i%#points+1]
   if (a[2]<=y and b[2]>y) or (b[2]<=y and a[2]>y) then xs[#xs+1]=a[1]+(y-a[2])*(b[1]-a[1])/(b[2]-a[2]) end
  end
  table.sort(xs)
  for i=1,#xs-1,2 do for x=math.ceil(xs[i]),math.floor(xs[i+1]) do im:drawPixel(x%W,y%H,c) end end
 end
end
for index,t in ipairs(themes) do
 local name,light,dark,kind,detail=table.unpack(t)
 detail=detail or {}
 local s=Sprite(W,H,ColorMode.RGB)
 local mass=Image(W,H,ColorMode.RGB)
 for y=0,H-1 do for x=0,W-1 do
  local stretchX=kind=='basalt' and .75 or 1.5
  local stretchY=kind=='strata' and 2/3 or 2
  local rx=math.floor(x/stretchX+index*79)%1024
  local ry=40+math.floor(y/stretchY+index*31)%384
  local pixel=rock:getPixel(rx,ry)
  if name=='forest' then mass:drawPixel(x,y,pixel)
  else
   local value=(pc.rgbaR(pixel)*.3+pc.rgbaG(pixel)*.6+pc.rgbaB(pixel)*.1-28)/75
   value=math.max(0,math.min(1,(value-.5)*(detail.contrast or 1)+.5))
   local low=kind=='strata' and {62,55,61} or dark
   local high=kind=='strata' and {181,127,76} or light
   mass:drawPixel(x,y,pc.rgba(math.floor(low[1]+(high[1]-low[1])*value),math.floor(low[2]+(high[2]-low[2])*value),math.floor(low[3]+(high[3]-low[3])*value),255))
  end
 end end
 s.layers[1].name='Continuous opaque '..name..' material';s:newCel(s.layers[1],1,mass,Point(0,0))
 local lit=Image(W,H,ColorMode.RGB);local shade=Image(W,H,ColorMode.RGB)
 -- Deliberately unequal ledge lengths and elevations, with chapter-specific geology.
 for n=0,10 do
  local x=(n*347+index*91)%W-120;local y=(n*193+index*67)%H-80
  local length=240+(n*131+index*53)%390
  local rise=(kind=='strata' and 18 or kind=='soil' and 35 or kind=='basalt' and 170 or 90)+(n*17)%50
  local depth=70+(n*43)%120
  polygon(lit,{{x,y},{x+length*.14,y+5},{x+length*.29,y-rise*.13},{x+length*.39,y-rise*.23},{x+length*.63,y-rise*.6},{x+length*.72,y-rise*.65},{x+length*.79,y-rise},{x+length*.9,y-rise+11},{x+length,y-rise+19},{x+length*.68,y-rise+43},{x+length*.27,y+37}},color(light,detail.ledgeOpacity or 85))
  polygon(shade,{{x+length*.27,y+37},{x+length*.68,y-rise+43},{x+length*.9,y-rise+11},{x+length,y-rise+19},{x+length*.91,y+depth*.3},{x+length*.8,y+depth*.56},{x+length*.84,y+depth},{x+length*.69,y+depth+10},{x+length*.56,y+depth+8},{x+length*.45,y+depth+30}},color(dark,detail.ledgeOpacity or 85))
  -- Short, broken horizontal sediment shelves; the cold chapters use oblique cleaves.
  if kind=='strata' or kind=='quarried' then
   polygon(shade,{{x-20,y+depth+62},{x+length*.5,y+depth+48},{x+length*.8,y+depth+56},{x+length*.35,y+depth+64}},color(dark,130))
  elseif kind=='ice' or kind=='slate' then
   polygon(lit,{{x+length*.3,y+42},{x+length*.66,y-rise+40},{x+length*.64,y-rise+47},{x+length*.29,y+48}},color(light,detail.seamOpacity or 170))
  end
  if detail.seamOpacity and n%3==0 then
   -- Local broken slate cleaves: dark recess with a narrow cold mineral lip.
   local cx=x+length*.54;local cy=y+depth*.3
   local run=95+(n*37)%125;local bend=13+(n*11)%29;local width=3+n%5
   local lean=n%2==0 and 1 or -1
   local function seam(points)
    local p={};for _,v in ipairs(points) do p[#p+1]={cx+v[1]*lean,cy+v[2]*run} end;return p
   end
   polygon(shade,seam({{0,0},{bend,.24},{bend-width,.48},{bend*1.5,.72},{bend*1.3,1},{bend*1.5-width,.73},{bend-width*2,.49},{bend-width,.25}}),color(dark,detail.seamOpacity))
   polygon(lit,seam({{bend,.24},{bend+width,.23},{bend,.47},{bend*1.5+width,.71},{bend*1.5,.72},{bend-width,.48}}),color(light,detail.seamOpacity))
  end
 end
 local l=s:newLayer();l.name='Light facing ledges - '..kind;s:newCel(l,1,lit,Point(0,0))
 l=s:newLayer();l.name='Recessed planes and broken seams';s:newCel(l,1,shade,Point(0,0))
 -- Sparse mineral grain at several scales, kept far below the road's contrast.
 local grain=Image(W,H,ColorMode.RGB)
 for n=0,13500 do
  local x=math.floor(hash(n,1,index)*W)
  local y=math.floor(hash(n,2,index)*H)
  local c=color(n%3==0 and light or dark,20+n%4*8)
  local dx=1+n%4;local dy=1+(n%3==0 and 2 or 0)
  for yy=0,dy do for xx=0,dx do grain:drawPixel((x+xx)%W,(y+yy)%H,c) end end
 end
 l=s:newLayer();l.name='Quiet mineral grain';s:newCel(l,1,grain,Point(0,0))
 s:saveAs(root..name..'.aseprite');s:close()
end
