import {Group} from 'three'

// Distant campus actors keep their route and local pose while hidden.
// Three would still compose every joint before rejecting the actor in both
// render passes. Refresh its whole rig on the first visible frame instead.
export class ActorGroup extends Group {
  updateMatrixWorld(force){
    this.updateWorldMatrix(false,false,force)
    for(const actor of this.children){
      if(actor.visible)actor.updateMatrixWorld(true)
    }
  }
}
