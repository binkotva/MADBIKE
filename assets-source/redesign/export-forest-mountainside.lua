local root = 'assets-source/redesign/'
local s = app.open(root .. 'forest-mountainside.aseprite')
assert(s.width == 2460 and s.height == 1560 and #s.layers == 3)
for _, layer in ipairs(s.layers) do
  assert(layer.isVisible and #layer.cels == 1)
end
app.command.ColorQuantization{ui=false, withAlpha=true, maxColors=256, algorithm='octree'}
app.command.ChangePixelFormat{ui=false, format='indexed', rgbmap='octree', fitCriteria='rgb'}
s:saveCopyAs(root .. 'exports/forest-opening.png')
s:saveCopyAs('src/scenery/redesign/forest-opening.png')
print('Reopened native granite foreground and exported its indexed composition.')
s:close()
