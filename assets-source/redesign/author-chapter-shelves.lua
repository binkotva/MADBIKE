-- Register the approved foreground painting to other routes. Atlas coordinates
-- above and below touch are independent of the world-locked geological face.
local root = 'assets-source/redesign/'
local knots = dofile(root .. 'granite-touchline.lua')
local worn = dofile(root .. 'granite-tread.lua')
local pc = app.pixelColor
local W,cap,wall,contact = 768,96,384,26

local function flatten(path)
  local sprite = app.open(path)
  local image = Image(sprite.width,sprite.height,ColorMode.RGB)
  image:drawSprite(sprite,1)
  sprite:close()
  return image
end
local function clamp(x,lo,hi) return math.max(lo,math.min(hi,x)) end
local function byte(x) return clamp(math.floor(x+.5),0,255) end
local function rgb(r,g,b,a) return pc.rgba(byte(r),byte(g),byte(b),byte(a or 255)) end
local function mix(a,b,t) return a+(b-a)*t end
local function smooth(t)
  t=clamp(t,0,1)
  return t*t*(3-2*t)
end
local function touch(x)
  for i=2,#knots do
    local a,b=knots[i-1],knots[i]
    if x<=b[1] then return mix(a[2],b[2],(x-a[1])/(b[1]-a[1])) end
  end
  return knots[#knots][2]
end

local original=flatten(root .. 'terrain-sources/opening-granite-spur.png')
local extra=112
local study=Image(W+extra,cap,ColorMode.RGB)
for x=0,study.width-1 do
  local sx=116+x*2
  local horizon=touch(sx)
  for y=0,cap-1 do
    local depth=y-contact
    -- Preserve the bulk of the near shoulder at its original scale. The
    -- farther knuckles and conifers sit beyond the contact line in perspective.
    local offset=depth*2
    if depth<0 then offset=offset*(1+.78*(depth/contact)^2) end
    study:drawPixel(x,y,original:getPixel(sx,math.floor(horizon+offset+.5)))
  end
end

-- An irregular cut through compatible facets preserves a continuous lip and
-- lighting direction at each wrap. Cutting empty sky is free, a silhouette
-- meeting an opaque stone is expensive.
local previous,parents={},{}
for y=0,cap-1 do
  local row={}; parents[y]={}
  for x=0,extra-1 do
    local p,q=study:getPixel(x,y),study:getPixel(W+x,y)
    local dr,dg,db=pc.rgbaR(p)-pc.rgbaR(q),pc.rgbaG(p)-pc.rgbaG(q),pc.rgbaB(p)-pc.rgbaB(q)
    local da=pc.rgbaA(p)-pc.rgbaA(q)
    local best=x
    if y>0 then for k=math.max(0,x-1),math.min(extra-1,x+1) do
      if previous[k]<previous[best] then best=k end
    end end
    row[x]=dr*dr+dg*dg+db*db+da*da*4+(previous[best] or 0)
    parents[y][x]=best
  end
  previous=row
end
local best=0
for x=1,extra-1 do if previous[x]<previous[best] then best=x end end
local seam={}
for y=cap-1,0,-1 do seam[y]=best;best=parents[y][best] end

-- Four lights per formation: clefts, rock in shadow, sky-facing rock, direct
-- sunlight. The vegetation/lichen/snow has its own ramp; blue reflected light
-- in a recess is never graded as moss. The winding/scaling of strata, relief
-- of the far verge, and mean thickness of the broken rock all vary by chapter.
local themes={
  forest={rock={{17,26,32},{55,61,62},{124,119,114},{237,215,161}},growth={{19,32,24},{56,64,30},{121,130,61},{211,192,108}},phase=0,relief=1,depth=46,grain=.40},
  canyon={rock={{65,34,43},{125,58,48},{191,103,63},{255,206,126}},growth={{72,40,42},{121,69,49},{177,111,64},{233,177,100}},phase=152,relief=.53,depth=34,grain=.07},
  alpine={rock={{28,42,65},{67,84,114},{132,147,159},{239,224,199}},growth={{35,55,60},{78,98,94},{149,164,135},{218,218,176}},phase=303,relief=.87,depth=52,grain=.24},
  coast={rock={{37,51,59},{82,91,90},{151,139,109},{250,223,151}},growth={{36,55,48},{70,89,62},{129,146,85},{212,210,137}},phase=445,relief=.70,depth=39,grain=.27},
  quarry={rock={{41,46,54},{83,88,90},{144,141,128},{225,211,168}},growth={{47,49,45},{83,83,66},{135,132,99},{205,189,141}},phase=647,relief=.49,depth=55,grain=.14},
  volcanic={rock={{28,27,38},{61,54,61},{103,85,85},{174,134,109}},growth={{37,32,40},{66,53,57},{103,78,66},{159,123,93}},phase=220,relief=.61,depth=47,grain=.10},
  autumn={rock={{30,29,34},{74,64,59},{142,118,89},{239,208,147}},growth={{39,40,29},{92,74,37},{165,122,53},{233,185,95}},phase=562,relief=.94,depth=45,grain=.31},
  glacier={rock={{28,46,62},{66,95,117},{130,163,182},{227,235,228}},growth={{60,84,100},{111,144,157},{181,204,205},{242,245,232}},phase=370,relief=.65,depth=54,grain=.12},
  dawn={rock={{30,33,47},{72,69,86},{146,126,119},{249,207,152}},growth={{34,42,39},{77,79,52},{139,130,76},{220,190,117}},phase=728,relief=.82,depth=45,grain=.30}
}
local function ramp(p,v)
  local i,t
  if v<.30 then i,t=1,v/.30 elseif v<.58 then i,t=2,(v-.30)/.28
  else i,t=3,(v-.58)/.42 end
  local a,b=p[i],p[i+1]
  return mix(a[1],b[1],t),mix(a[2],b[2],t),mix(a[3],b[3],t)
end

for name,t in pairs(themes) do if not app.params.theme or app.params.theme==name then
  local mass=flatten(root .. 'terrain/' .. name .. '.aseprite')
  local sprite=Sprite(W,cap+wall,ColorMode.RGB)
  sprite.layers[1].name='Unbroken geological face / '..name
  local base=sprite.cels[1].image
  for y=0,wall-1 do for x=0,W-1 do
    base:drawPixel(x,y+cap,mass:getPixel(x*2,y*2))
  end end
  local function layer(label)
    local l=sprite:newLayer();l.name=label
    return sprite:newCel(l,1,Image(sprite.spec)).image
  end
  local rock=layer('Fractured shoulder and distant knuckles')
  local verge=layer('Lichen, scree and exposed mineral caps')
  local tread=layer('Worn riding line through the verge')
  for x=0,W-1 do
    local u=(x+t.phase)%W
    local angle=2*math.pi*u/W
    local sx=math.floor(u+13*math.sin(2*angle)+6*math.sin(3*angle))%W
    for y=0,cap-1 do
      local d=y-contact
      local sy=math.floor(contact+(d<0 and d/t.relief or d)+.5)
      if sy>=0 and sy<cap then
        local p=study:getPixel(sx<=seam[sy] and sx+W or sx,sy)
        if pc.rgbaA(p)>=145 then
          local r,g,b=pc.rgbaR(p),pc.rgbaG(p),pc.rgbaB(p)
          local value=(r*.28+g*.58+b*.14)/255
          local foliage=smooth((g-b-9)/28)*smooth((g-r*.78)/16)
          local v=value
          -- On the glacier the lichen-bearing upward planes accumulate snow;
          -- on sandstone and basalt the same material breaks become dry grit.
          if name=='glacier' then v=clamp(v+.12*foliage,0,1) end
          local rr,rg,rb=ramp(t.rock,v)
          local gr,gg,gb=ramp(t.growth,v)
          local nr=mix(rr,gr,foliage)+(r-value*255)*t.grain
          local ng=mix(rg,gg,foliage)+(g-value*255)*t.grain
          local nb=mix(rb,gb,foliage)+(b-value*255)*t.grain
          -- Feather into the geological face through the original fissures.
          -- Sunward facets last farther down than scree in recessed pockets.
          -- The transition has no full-width horizontal ending.
          local foot=t.depth+9*math.sin(3*angle)+6*math.sin(7*angle)+(v-.48)*23
          local coverage=(1-smooth((d-foot+9)/20))*(1-smooth((d-56)/13))
          if coverage>0 then
            local target=foliage>.42 and verge or rock
            if math.abs(d)<4 and foliage>.07 then
              local wornColor=worn(p,d*.22)
              local loss=math.abs(pc.rgbaR(wornColor)-r)+math.abs(pc.rgbaG(wornColor)-g)
              local weight=clamp(loss/70,0,.92)
              local tr,tg,tb=ramp(t.rock,clamp(v+.105,0,1))
              nr,ng,nb=mix(nr,tr,weight),mix(ng,tg,weight),mix(nb,tb,weight)
              target=tread
            end
            target:drawPixel(x,y,rgb(nr,ng,nb,coverage*255))
          end
        end
      end
    end
  end
  sprite:saveAs(root .. 'shelves/'..name..'.aseprite')
  sprite:close()
  print('Registered foreground: '..name)
end end
