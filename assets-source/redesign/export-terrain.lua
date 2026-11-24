local root='assets-source/redesign/'
for _,name in ipairs({'forest','canyon','alpine','coast','quarry','volcanic','autumn','glacier','dawn'}) do
  local s=app.open(root .. 'shelves/' .. name .. '.aseprite')
  assert(s.width==768 and s.height==480 and #s.layers==2)
  app.command.FlattenLayers()
  app.command.ColorQuantization{ui=false,withAlpha=true,maxColors=256,algorithm='octree'}
  app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgba'}
  -- Quantisation may share a near-opaque tread entry with an opaque
  -- wall pixel. Keep the world-facing rock opaque against the scenery.
  local palette=s.palettes[1]
  local repair={}
  for i=0,#palette-1 do
    local c=palette:getColor(i)
    if c.alpha<255 then
      local best,bestError=nil,math.huge
      for j=0,#palette-1 do
        local p=palette:getColor(j)
        if p.alpha==255 then
          local error=(c.red-p.red)^2+(c.green-p.green)^2+(c.blue-p.blue)^2
          if error<bestError then best,bestError=j,error end
        end
      end
      repair[i]=assert(best)
    end
  end
  local image=s.cels[1].image
  for pixel in image:pixels(Rectangle(0,96,768,384)) do
    local index=repair[pixel()]
    if index~=nil then pixel(index) end
  end
  s:saveCopyAs(root .. 'exports/terrain/'..name..'.png')
  s:saveCopyAs('src/scenery/redesign/terrain/'..name..'.png')
  s:close()
end
