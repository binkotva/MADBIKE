-- Course01 mountain-flank composition. Native Aseprite assembly, reprojection,
-- material grading, shoulder masks and foreground occlusion. Source paintings are
-- original project plates; their provenance is maintained in terrain-sources.
local points={{-95,34},{-76.25,33.25},{-68,29.5},{-62.25,22.75},{-59.75,16.25},{-55.25,10.5},{-50.25,5.75},{-44,3},{-27,1.5},{-16,1.5},{-12.5,2.25},{-9,1.25},{-1.5,-2},{9.75,-7.75},{20.25,-10},{27,-10.5},{30.25,-9.5},{34.25,-7.5},{37.25,-11.5},{41,-9.25},{48.25,-11.25},{54,-13},{61,-13.75},{67.5,-13.75},{73.25,-11.75},{78,-8.75},{82,-5.75},{85.5,-3},{90.5,-.25},{95.25,1.5},{101.5,1.75},{110,1},{115.5,.75},{120.75,2.5},{125.5,6}}
local W,H,P,L,T=2460,1560,6,-140,60
local s=Sprite(W,H,ColorMode.RGB)
local function layer(name,first) local l=first and s.layers[1] or s:newLayer();l.name=name;return first and s.cels[1].image or s:newCel(l,1,Image(s.spec)).image end
local base=layer('01 Continuous sunlit meadow and rock faces',true)
local stone=layer('02 Upper-bank mineral exposures')
local paths=layer('03 Receding connected switchbacks')
local bench=layer('04 Playable sunlit trail and natural shoulders')
local front=layer('05 Rock prows and cedar occlusion')
local function load(path) local q=app.open(path);app.command.ChangePixelFormat{ui=false,format='rgb'};local im=Image(q.spec);im:drawSprite(q,1);q:close();return im end
local meadow=load('assets-source/redesign/terrain-sources/opening-meadow.png')
local tread=load('assets-source/redesign/terrain-sources/opening-tread.png')
app.activeSprite=s
local function rgb(r,g,b) return app.pixelColor.rgba(math.max(0,math.min(255,math.floor(r))),math.max(0,math.min(255,math.floor(g))),math.max(0,math.min(255,math.floor(b))),255) end
local function channels(p) return app.pixelColor.rgbaR(p),app.pixelColor.rgbaG(p),app.pixelColor.rgbaB(p) end
local function ground(x) for i=2,#points do local a,b=points[i-1],points[i];if x<=b[1] then return a[2]+(b[2]-a[2])*(x-a[1])/(b[1]-a[1]) end end return 6-(x-125.5)*.85 end
local function top(x) return ground(x)+3.5+math.sin(x*.14)*1.0+math.sin(x*.41)*.35 end
local function xy(x,y) return math.floor((x-L)*P+.5),math.floor((T-y)*P+.5) end
local function pixel(im,x,y,c) if x>=0 and y>=0 and x<W and y<H then im:drawPixel(x,y,c) end end
local function meadowPixel(wx,wy)
 local sx=math.floor((wx+75)*6.5)%meadow.width
 local sy=math.floor((25-wy)*6.5)
 if sy>=meadow.height then sy=meadow.height-210+(sy-meadow.height)%210 end
 sy=math.max(0,sy)
 local r,g,b=channels(meadow:getPixel(sx,sy))
 return rgb(r*.99+2,g*.95+3,b*1.01+5)
end
for x=0,W-1 do local wx=L+x/P;local crest=math.floor((T-top(wx))*P)+math.floor(math.sin(x*.47)*1.5+math.sin(x*.19))
 for y=math.max(0,crest),H-1 do pixel(base,x,y,meadowPixel(wx,T-y/P)) end
end
-- A few individually shaped fragments lift the near bank out of the meadow.
-- They use the same spatial material field, so the shoulder has no pasted tile.
for _,sp in ipairs({{-15,3,8,1.2},{34,-5,4,1.0},{82,-2,6,1.3},{116,4,5,.8}}) do
 local ox,oy=xy(sp[1],sp[2]);for x=0,sp[3]*P do for y=0,sp[4]*P do
  if y>math.sin(x*.23)*2+2 then pixel(stone,ox+x,oy+y,meadowPixel(sp[1]+x/P,sp[2]-y/P)) end
 end end
end
local lower={{124,5},{130,3},{136,-.5},{140,-5},{139,-9},{135,-11},{126,-11.7},{114,-10.2},{102,-11},{91,-15},{80,-20},{68,-24},{54,-25},{41,-23.5},{29,-20.5},{14,-15},{0,-10.8},{-12,-8.4},{-21,-10},{-27,-13},{-30,-17},{-29,-20.5},{-25,-23},{-18,-23.5},{-8,-21.2},{5,-21},{20,-26},{35,-30},{50,-31},{63,-29.7},{73,-30},{79,-33},{80,-36.5},{76,-39.2},{67,-40},{53,-38.7},{39,-38},{25,-40},{8,-45},{-12,-47},{-31,-44},{-48,-42}}
-- Rasterise the trace by nearest centreline distance. The same physical vertices
-- are used for the playable lane; the texture supplies its breadth, not a new edge.
local function paintTrail(im,route,main)
 local nearest={};local arclength=0
 for i=2,#route do local a,b=route[i-1],route[i];local ax,ay=xy(a[1],a[2]);local bx,by=xy(b[1],b[2]);local dx,dy=bx-ax,by-ay;local len=math.sqrt(dx*dx+dy*dy)
  local progress=(i-2)/(#route-2);local radius=main and 1.9 or (1.36-progress*.52);local rr=radius*P;local reach=rr+(main and 0 or 4)
  for y=math.max(0,math.floor(math.min(ay,by)-reach)),math.min(H-1,math.ceil(math.max(ay,by)+reach)) do for x=math.max(0,math.floor(math.min(ax,bx)-reach)),math.min(W-1,math.ceil(math.max(ax,bx)+reach)) do
   local t=math.max(0,math.min(1,((x-ax)*dx+(y-ay)*dy)/(len*len)))
   local xx,yy=x-ax-t*dx,y-ay-t*dy;local d=math.sqrt(xx*xx+yy*yy);local key=y*W+x
   if d<=reach and (not nearest[key] or d<nearest[key]) then nearest[key]=d
    local signed=(dx*yy-dy*xx)>=0 and d or -d
    local u=math.floor((arclength+t*len)*1.7)%tread.width
    local v=math.floor(400+signed/rr*205+math.sin(u*.07)*3)
    v=math.max(0,math.min(tread.height-1,v))
    local r,g,b=channels(tread:getPixel(u,v))
    if not main then r=r*.70+76*.30;g=g*.70+98*.30;b=b*.70+102*.30 end
    local irregular=main and 0 or (math.sin(u*.13)*.65+math.sin(u*.037)*.5)
    local fade=math.max(0,math.min(1,(rr-d+irregular)/(main and 2.3 or 1.6)))
    local br,bg,bb=channels(base:getPixel(x,y))
    if d>rr and not main and yy>0 then
     -- A shallow cast shadow on the rock below the outer shoulder. Its extent
     -- follows individual chips; it is neither a black outline nor another lane.
     local width=2.5+math.sin(u*.055)*1.0+math.sin(u*.19)*.45
     local shade=math.max(0,1-(d-rr)/width)*(.21+math.sin(u*.031)*.06)
     pixel(im,x,y,rgb(br*(1-shade),bg*(1-shade*.88),bb*(1-shade*.60)))
    elseif d<=rr then
     pixel(im,x,y,rgb(r*fade+br*(1-fade),g*fade+bg*(1-fade),b*fade+bb*(1-fade)))
    end
   end
  end end
  arclength=arclength+len
 end
end
paintTrail(paths,lower,false);paintTrail(bench,points,true)
-- The outer lips of real stone spurs cover portions of the receding lane.
-- Restore the matching meadow pixels through an irregular hand-shaped mask.
for _,p in ipairs({{67,-24,5.2,3.8},{-23,-14,4.2,4.8},{112,-10.4,3.6,2.2}}) do
 local ox,oy=xy(p[1],p[2]);for y=0,p[4]*P do for x=0,p[3]*P do
  local nx=x/(p[3]*P);local ny=y/(p[4]*P)
  if nx>.12+ny*.12+math.sin(ny*18)*.06 and nx<1-ny*.25 and ny>.10+nx*.3 and ny<.90-nx*.15 then
   pixel(front,ox+x,oy+y,base:getPixel(ox+x,oy+y))
  end
 end end
end
-- Existing painted cedar crowns stand in front of the distant traverse.
-- Select the actual green needles inside individually placed crown envelopes;
-- restore the same spatial meadow pixels, preserving branch-edge gaps.
local crowns={{315,148,345,73},{375,116,345,70},{443,220,365,45},
 {490,288,430,48},{563,339,435,40},{793,374,485,39},{887,363,500,52},
 {1490,205,337,48},{1546,157,304,62},{1624,188,296,45},{1660,174,291,39}}
for y=0,H-1 do for x=0,W-1 do
 if app.pixelColor.rgbaA(paths:getPixel(x,y))>0 then
  local wx,wy=L+x/P,T-y/P
  if wy<ground(wx)-3 then
   local sx=math.floor((wx+75)*6.5)%meadow.width;local sy=math.floor((25-wy)*6.5)
   for _,c in ipairs(crowns) do
    if sy>=c[2] and sy<=c[3] and math.abs(sx-c[1])<c[4]*(sy-c[2])/(c[3]-c[2])+3 then
     local q=base:getPixel(x,y);local r,g,b=channels(q)
     if r<105 and g>r*1.12 and b<g*.98 then pixel(front,x,y,q) end
     break
    end
   end
  end
 end
end end
s:saveAs('assets-source/redesign/forest-mountainside.aseprite');s:close()
