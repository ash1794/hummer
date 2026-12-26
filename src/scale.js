// A plan coordinate describes geography. A simulation unit describes a
// physical size. Match the mapped separation of the two east gates once,
// then author objects such as people, benches and stairs at human scale.
export const METRES=.60
export const GATE_SPAN=358.2
export const PLAN=GATE_SPAN/(214*METRES)
export const CAT_SCALE=.37
export const bodyRadius=scale=>.32*scale+.04
export const metres=d=>d*METRES
export const fromMetres=d=>d/METRES
export const mapPoint=(x,z)=>({x:x*PLAN,z:z*PLAN})
