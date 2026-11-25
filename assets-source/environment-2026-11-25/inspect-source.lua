local s=app.open('assets-source/redesign/shelves/alpine.aseprite')
print(s.width,s.height,#s.layers,#s.frames,s.colorMode)
for _,l in ipairs(s.layers) do print(l.name,l.isVisible,l.opacity,#l.cels) end
s:close()
