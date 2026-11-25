-- Native cel master. The root of every motif sits at (24,21) on the collision contour.
local W,H=48,40
local materials={
  -- shadow, midtone, sunward edge, accent, disturbed material; two natural verge motifs
  {'263f38','4a6745','8a9c55','bfba74','cebd83','fern','grass'},
  {'78453a','ad6350','d08b65','efb47b','eab581','sage','talus'},
  {'303e55','546784','99bad9','fff0c2','f0fbff','snowbrush','cornice'},
  {'3d575e','688681','acafa0','d6cf9a','cce8df','rush','pool'},
  {'42444a','68665f','9e9b84','d1c09a','c3b59b','talus','shale'},
  {'433943','685057','966252','df9c61','e2a269','fumarole','shale'},
  {'694236','9b583d','c68641','e7b75c','e8a148','leaves','seedgrass'},
  {'182b3d','344b58','6b8489','b6abaa','a4d7e4','drain','strap'},
  {'355779','6594b3','a4cddd','e3f4ec','d6f3ff','icicle','cornice'},
  {'494958','77745e','a59576','ecc79c','d7bf9c','asters','seedgrass'},
}
local function rgba(hex,alpha)
  return app.pixelColor.rgba(tonumber(hex:sub(1,2),16),tonumber(hex:sub(3,4),16),tonumber(hex:sub(5,6),16),alpha or 255)
end
local function round(x) return math.floor(x+.5) end
local S=Sprite(W*20,H,ColorMode.RGB)
local layers={S.layers[1],S:newLayer(),S:newLayer()}
layers[1].name='Roots, stone bedding and fasteners'
layers[2].name='Stems, seams and loose surface'
layers[3].name='Dislodged grains, drops and leaves'
for f=2,24 do S:newEmptyFrame() end
local idle={0,.4,.85,1,.5,0,-.65,-.5}
local bend={.50,1,.83,.45,-.23,-.34,.13,0}
local paths={{-6,16,3},{-2,11,6},{4,15,4},{7,10,2},{-4,12,4}}
for f=1,24 do
  S.frames[f].duration=f<=8 and .18 or .1
  local sheets={Image(W*20,H,ColorMode.RGB),Image(W*20,H,ColorMode.RGB),Image(W*20,H,ColorMode.RGB)}
  for index,p in ipairs(materials) do
    local dark,mid,lit,accent,chip=rgba(p[1]),rgba(p[2]),rgba(p[3]),rgba(p[4]),rgba(p[5])
    for variant=0,1 do
      local motif=p[6+variant]
      local origin=((index-1)*2+variant)*W
      local im=sheets[1]
      local function dot(x,y,col)
        x=round(x); y=round(y)
        if x>=0 and y>=0 and x<W and y<H then im:drawPixel(x+origin,y,col) end
      end
      local function line(x0,y0,x1,y1,col)
        local steps=math.max(1,math.ceil(math.max(math.abs(x1-x0),math.abs(y1-y0))))
        for j=0,steps do dot(x0+(x1-x0)*j/steps,y0+(y1-y0)*j/steps,col) end
      end
      local function poly(vertices,col)
        for y=0,H-1 do
          local crossings={}
          for k,b in ipairs(vertices) do
            local a=vertices[(k-2)%#vertices+1]
            if (a[2]<=y and b[2]>y) or (b[2]<=y and a[2]>y) then
              table.insert(crossings,a[1]+(y-a[2])*(b[1]-a[1])/(b[2]-a[2]))
            end
          end
          table.sort(crossings)
          for k=1,#crossings-1,2 do for x=math.ceil(crossings[k]),math.floor(crossings[k+1]) do dot(x,y,col) end end
        end
      end
      local function flake(x,y,size,col)
        line(x,y,x+size,y,col)
        if size>1 then line(x+1,y+1,x+size-1,y+1,col) end
      end
      local reactive=f>8
      local step=(f-1)%8+1
      local direction=f>16 and -1 or 1
      local motion=reactive and bend[step]*direction or idle[step]*.22
      local t=reactive and (step-1)/7 or 0
      local leaf=motif=='leaves'
      local gravel=motif=='talus' or motif=='shale'
      local frozen=motif=='cornice' or motif=='icicle'
      local water=motif=='pool' or motif=='drain'
      local plant=motif=='fern' or motif=='grass' or motif=='rush' or motif=='seedgrass' or motif=='sage' or motif=='asters' or motif=='snowbrush'
      if plant then
        flake(18,21,8,dark);flake(27,21,3,mid)
        im=sheets[2]
        for k,path in ipairs(paths) do
          local baseX=20+k*1.3
          local high=path[2]*(motif=='snowbrush' and .65 or 1)
          local lean=path[1]+motion*(path[2]*.75)
          local tipX=baseX+lean
          local tipY=21-high+math.abs(motion)*high*.40
          local halfX=baseX+lean*.23
          local halfY=21+(tipY-21)*.52
          local stem=mid
          if motif=='snowbrush' then stem=rgba('845138') end
          line(baseX,21,halfX,halfY,stem);line(halfX,halfY,tipX,tipY,stem)
          if motif=='fern' or motif=='sage' or motif=='snowbrush' then
            for branch=1,3 do
              local along=branch*.21
              local bx=halfX+(tipX-halfX)*along
              local by=halfY+(tipY-halfY)*along
              local wing=4-branch*.7
              line(bx,by,bx-wing,by-2,mid);line(bx,by,bx+wing,by-2,lit)
              if motif=='snowbrush' then flake(bx-wing,by-3,2,lit) end
            end
            if motif=='snowbrush' then flake(tipX-1,tipY,2,accent) end
          elseif motif=='asters' then
            flake(tipX-1,tipY,2,rgba('c59393'));dot(tipX+1,tipY-1,accent)
          elseif motif=='seedgrass' or motif=='rush' then
            line(tipX,tipY+2,tipX+1,tipY-2,lit);dot(tipX+1,tipY-2,accent)
          else line(halfX,halfY,tipX,tipY,lit) end
        end
      elseif gravel or leaf then
        flake(14,21,15,dark);flake(29,20,4,mid)
        im=sheets[2]
        for k=1,8 do
          local x=12+(k*13)%23
          local y=19+(k*3)%4
          local lift=reactive and math.max(0,math.sin(t*math.pi))*((k%3)+1) or 0
          local shift=reactive and lift*direction or 0
          if leaf then
            x=x+shift;y=y-lift
            line(x-2,y,x+2,y-2,k%2==0 and lit or mid);flake(x,y-1,2,accent)
            if k%3==0 then dot(x+2,y-3,lit) end
          else
            local size=motif=='shale' and 4 or 3
            flake(x+shift,y-lift,size,mid);line(x+shift+1,y-lift-1,x+shift+size-1,y-lift-2,lit)
          end
        end
      elseif frozen then
        poly({{11,21},{18,19},{25,20},{28,18},{35,21},{28,25},{16,25}},mid)
        im=sheets[2]
        if motif=='icicle' then
          for k=1,5 do
            local x=14+k*3
            local tip=24+(k*3)%7
            local swing=motion*(k%3)
            poly({{x-1,21},{x+2,21},{x+swing,tip}},lit);line(x,21,x+swing,tip-1,accent)
          end
        else
          poly({{10,21},{15,19},{20,19},{23,17},{30,18},{35,21},{30,22},{27,23},{18,22}},lit)
          line(13,20,22,19,chip);line(23,18,30,18,accent)
          if not reactive or step>=6 then flake(22,22,4,chip) end
        end
      elseif water then
        poly({{10,21},{16,19},{29,19},{37,21},{30,23},{17,23}},dark)
        if motif=='drain' then
          for k=0,4 do line(14+k*4,21,16+k*4,20,mid) end
          line(14,22,32,22,lit)
        end
        im=sheets[2]
        local ripple=(step-1)%4
        line(15+ripple,21,18+ripple,21,lit);line(26-ripple,20,29-ripple,20,chip)
        if reactive and step<6 then
          line(18-step,21,22-step,21,lit);line(27+step,21,29+step,21,chip)
        end
      elseif motif=='strap' then
        flake(17,22,3,mid);flake(28,22,3,mid);dot(18,22,lit);dot(29,22,lit)
        im=sheets[2]
        local dx=motion*4
        line(18,23,22+dx,30,dark);line(22+dx,30,26+dx,29,mid);line(26+dx,29,29,23,lit)
        line(22+dx,29,24+dx,30,lit)
      elseif motif=='fumarole' then
        flake(13,21,16,dark);line(17,20,23,19,mid);line(24,20,30,20,lit)
        im=sheets[2]
        for k=0,2 do
          local age=((step-1+k*3)%8)/8
          local x=23+math.sin(age*4+k)*2+motion*age*8
          local y=19-age*11
          flake(x,y,1+math.floor(age*3),rgba('a28c83',round((1-age)*135)))
        end
      end
      im=sheets[3]
      if reactive and step>=2 and step<=7 then
        local falling=frozen or gravel or motif=='strap' or motif=='snowbrush'
        for k=1,5 do
          local q=(step-1)/7
          local originX=17+(k*5)%12
          local x=originX+direction*((k%3)+1)*q*4
          local y=20+q*q*(falling and (10+k*2) or (7+k))
             - math.sin(q*math.pi)*(falling and (1+k%3) or (4+k%5))
          local col=chip
          if leaf and k%2==0 then col=lit end
          if motif=='strap' then col=mid end
          if k%2==0 and step<6 then flake(x,y,leaf and 2 or 1,col) else dot(x,y,col) end
        end
      end
    end
  end
  for i,l in ipairs(layers) do
    local old=l:cel(f);if old then S:deleteCel(old) end
    S:newCel(l,f,sheets[i],Point(0,0))
  end
end
for i,name in ipairs({'wind and quiet surface','tire travelling right','tire travelling left'}) do
  local tag=S:newTag((i-1)*8+1,i*8);tag.name=name;tag.aniDir=AniDir.FORWARD
end
S:saveAs('assets-source/road-motion/verge.aseprite');S:close()
