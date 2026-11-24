local s=app.open('assets-source/redesign/forest-mountainside.aseprite')
assert(s.width==2460 and s.height==1560 and #s.layers==5)
for _,l in ipairs(s.layers) do assert(l.isVisible and #l.cels==1) end
app.command.ColorQuantization{ui=false,withAlpha=true,maxColors=256,algorithm='octree'}
app.command.ChangePixelFormat{ui=false,format='indexed',rgbmap='octree',fitCriteria='rgb'}
s:saveCopyAs('assets-source/redesign/exports/forest-opening.png')
s:saveCopyAs('src/scenery/redesign/forest-opening.png')
print('Reopened 2460x1560 native with five authored layers; exported indexed composition')
s:close()
