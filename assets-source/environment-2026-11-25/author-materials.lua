-- Native layered edits of the accepted chapter sources. No generated frame is imported.
local root='assets-source/environment-2026-11-25/'
local pc=app.pixelColor
local function rgb(r,g,b,a) return pc.rgba(math.floor(r+.5),math.floor(g+.5),math.floor(b+.5),a or 255) end
local function mix(a,b,t) return a+(b-a)*t end
local function layer(s,name) local l=s:newLayer();l.name=name;return s:newCel(l,1,Image(s.spec)).image end
local function clamp(v,a,b) return math.max(a,math.min(b,v)) end
local function poly(im,pts,c)
 local lo,hi=480,0
 for _,p in ipairs(pts) do lo=math.min(lo,p[2]);hi=math.max(hi,p[2]) end
 for y=math.ceil(lo),math.floor(hi) do
  local hits={}
  for i,a in ipairs(pts) do local b=pts[i%#pts+1];if (a[2]<=y and b[2]>y) or (b[2]<=y and a[2]>y) then hits[#hits+1]=a[1]+(y-a[2])*(b[1]-a[1])/(b[2]-a[2]) end end
  table.sort(hits)
  for k=1,#hits-1,2 do for x=math.ceil(hits[k]),math.floor(hits[k+1]) do if y>=0 and y<480 then im:drawPixel(x%768,y,c) end end end
 end
end
local ledges={
 {{-32,65},{61,27},{105,26},{73,41},{-32,80}},
 {{83,103},{173,59},{212,48},{165,78},{103,113}},
 {{236,51},{309,28},{339,27},{302,40},{250,61}},
 {{348,76},{413,50},{447,47},{418,62},{365,85}},
 {{447,120},{506,94},{538,91},{511,107},{463,130}},
 {{580,158},{648,123},{680,122},{651,140},{595,168}},
 {{-30,214},{64,174},{115,162},{90,183},{-30,229}},
 {{113,233},{195,195},{251,183},{224,203},{133,243}},
 {{270,208},{334,183},{372,180},{343,196},{290,219}},
 {{387,277},{457,248},{492,240},{468,259},{407,288}},
 {{570,326},{656,293},{690,290},{665,306},{591,338}},
 {{14,368},{90,338},{134,329},{111,345},{30,380}},
 {{688,52},{749,27},{793,26},{767,42},{703,62}}
}
for _,name in ipairs({'alpine','glacier','forest','canyon','coast','quarry','volcanic','autumn','dawn'}) do if not app.params.theme or app.params.theme==name then
 local s=app.open('assets-source/redesign/shelves/'..name..'.aseprite')
 assert(s.width==768 and s.height==480 and #s.layers==4)
 local old=Image(s.spec);old:drawSprite(s,1)
 local stone=layer(s,'Local stone light — cool clefts and restrained sun')
 local cover=layer(s,(name=='alpine' or name=='glacier') and 'Snow banks on upward shelves' or 'Local surface deposits')
 local tread=layer(s,'Compressed riding line — contact at row 26')
 local snow=name=='alpine' or name=='glacier'
 for y=0,479 do for x=0,767 do
  local p=old:getPixel(x,y);local a=pc.rgbaA(p)
  if a>0 then
   local r,g,b=pc.rgbaR(p),pc.rgbaG(p),pc.rgbaB(p)
   if snow then
    local v=r*.28+g*.55+b*.17
    local warm=clamp((r-b-12)/90,0,1)
    local amount=y<96 and .76 or .36
    local nr=mix(r,v*.83+6,amount*(1-warm*.6))
    local ng=mix(g,v*.96+13,amount*(1-warm*.6))
    local nb=mix(b,v*1.1+23,amount*(1-warm*.6))
    stone:drawPixel(x,y,rgb(clamp(nr,0,255),clamp(ng,0,255),clamp(nb,0,255),a))
   elseif y<96 then
    -- Remove the old yellow-green cast where the chapter has no living verge.
    local t= name=='coast' and .30 or name=='quarry' and .22 or name=='volcanic' and .35 or 0
    if t>0 then local v=r*.3+g*.6+b*.1; stone:drawPixel(x,y,rgb(mix(r,v*1.03,t),mix(g,v,t),mix(b,v*.94,t),a)) end
   end
  end
 end end
 if snow then
  -- Broad native pixel banks on the actual exposed shoulder silhouette.
  for x=0,767 do
   local phase=x/768*math.pi*2
   local back=13+math.floor(4*math.sin(phase*5)+2*math.sin(phase*13))
   local front=33+math.floor(5*math.sin(phase*7)+2*math.sin(phase*17))
   for y=0,58 do
    local p=old:getPixel(x,y)
    if pc.rgbaA(p)>180 then
     local bank=(y<back and y>back-10) or (y>29 and y<front)
     if name=='glacier' then bank=bank or (y<22 and y>7) end
     if bank then
      local edge=(y==back-1 or y==front-1)
      local c=edge and rgb(121,161,199) or y<back-3 and rgb(228,237,231) or rgb(191,216,229)
      -- A few two-pixel exposed breaks preserve a natural crust.
      if not ((math.floor(x/7)+math.floor(y/3)*3)%23==0) then cover:drawPixel(x,y,c) end
     end
     if y>=23 and y<=27 then
      local worn=(math.floor(x/3)+math.floor(y/2))%11
      tread:drawPixel(x,y,worn==0 and rgb(126,151,169) or worn<3 and rgb(170,195,211) or rgb(200,216,222))
     end
    end
   end
  end
  for i,pts in ipairs(ledges) do
   local shadow,top={},{}
   for j,p in ipairs(pts) do shadow[j]={p[1],p[2]+96+3};top[j]={p[1],p[2]+96} end
   poly(cover,shadow,rgb(95,137,180))
   poly(cover,top,rgb(204,226,237))
   local upper={}
   for j,p in ipairs(pts) do upper[j]={p[1]+(j%2==0 and -2 or 2),p[2]+96-1} end
   -- Light remains cooler than the sunlit granite; this is snow, not a yellow cap.
   poly(cover,upper,rgb(225,237,237))
  end
  -- Resolve the sketched banks against the real upward-facing mineral planes.
  -- The mask only guides placement; original rock fissures break the snow edge.
  for y=96,479 do for x=0,767 do
   if pc.rgbaA(cover:getPixel(x,y))>0 then
    local p=old:getPixel(x,y)
    local r,g,b=pc.rgbaR(p),pc.rgbaG(p),pc.rgbaB(p)
    local value=r*.3+g*.6+b*.1
    if value<122 or g-b<17 or r-g<4 then cover:drawPixel(x,y,0)
    else
     local shade=clamp((value-115)/100,0,1)
     local broken=(math.floor(x/3)*7+math.floor(y/2)*11)%19
     local edge=broken<2 and .32 or 1
     cover:drawPixel(x,y,rgb(mix(145,237,shade),mix(178,242,shade),mix(207,239,shade),math.floor(235*edge*clamp(math.min(x,767-x)/28,0,1))))
    end
   end
  end end
 else
  -- A narrow compressed contact line belongs to each material; its original
  -- mineral variation remains visible rather than becoming a graphic outline.
  local contactColors={forest={137,133,105},canyon={206,139,91},coast={198,189,151},quarry={175,171,153},volcanic={102,88,91},autumn={173,132,78},dawn={177,155,119}}
  local target=contactColors[name]
  for x=0,767 do for y=24,27 do
   local p=old:getPixel(x,y)
   if pc.rgbaA(p)>210 then
    local r,g,b=pc.rgbaR(p),pc.rgbaG(p),pc.rgbaB(p)
    local t=.20+.08*math.sin(x/768*math.pi*8)
    tread:drawPixel(x,y,rgb(mix(r,target[1],t),mix(g,target[2],t),mix(b,target[3],t),255))
   end
  end end
  -- Material-specific deposits stay sparse and leave the contact contour clear.
  for x=0,767 do for y=8,43 do
   local p=old:getPixel(x,y);local a=pc.rgbaA(p)
   local cluster=math.sin(x/768*math.pi*8)+.6*math.sin(x/768*math.pi*22)+math.cos(y/4)
   if a>210 and (y<23 or y>29) and cluster>1.65 then
    local c=nil
    if name=='forest' then c=rgb(84,103,58,160)
    elseif name=='canyon' then c=rgb(214,146,95,160)
    elseif name=='coast' then c=rgb(206,203,170,180)
    elseif name=='quarry' then c=rgb(169,165,144,165)
    elseif name=='volcanic' then c=rgb(58,53,64,200)
    elseif name=='autumn' then c=(math.floor(x/3)%2==0) and rgb(177,91,38,210) or rgb(202,137,48,210)
    elseif name=='dawn' then c=rgb(137,143,108,150) end
    if c then cover:drawPixel(x,y,c) end
   end
  end end
 end
 s:saveAs(root..name..'.aseprite');s:close()
end end
