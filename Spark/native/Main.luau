local session
function start()
    local saved=Save.load()
    local assets={garden=self.garden,golden=self.golden,purr=self.purr,moments=self.moments,heading=self.heading,reading=self.reading}
    local h={now=0,quiet=saved.quiet==true,keys={},stack={},pointers={},nextSave=2}
    World.prepare(h)
    HUD.prepare(h,assets)
    Sound.prepare(h,assets)
    h.sim=SparkAdapter.new(Game,World.bindings(h),saved)
    h.sim.touch=h.portrait
    HUD.draw(h)
    session=h
end
function update()
    local h=session
    if not h then return end
    local dt=math.clamp(Time.deltaTime,0,.1)
    h.now+=dt
    HUD.measure(h)
    Drive.poll(h)
    local g=h.sim:step(dt,h.aspect)
    World.step(h,g)
    Sound.step(h,dt)
    HUD.draw(h)
    local final=g.class and g.class.done or g.story and g.story.finished or false
    if h.now>h.nextSave or h.mode~=g.mode or final~=h.final or g.paused~=h.wasPaused then
        h.nextSave=h.now+2
        h.mode,h.final,h.wasPaused=g.mode,final,g.paused
        Save.flush(h)
    end
end
