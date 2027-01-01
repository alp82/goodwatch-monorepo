// React's document listener finishes hydration synchronously on a discrete event, even pointerdown.
// Keep just these two controls out of that path until the route commits. Never prevent default:
// scrolling, cancellation and keyboard activation still determine whether a click happens.
// Like the title-page recorder, keep one click per control, with a second toggle cancelling the first.
export const START_TAPS = `(function(w){
var events="pointerdown pointerup touchstart touchend mousedown mouseup focusin click".split(" "),dice,menu,spin;
function record(e){
var b=e.target.closest&&e.target.closest("button[data-start-dice],button[data-account-key]");
if(!b||b.disabled)return;
e.stopPropagation();
if(e.type!=="click")return;
if(b.hasAttribute("data-account-key")){
if(menu){menu.removeAttribute("aria-busy");menu=null}
else{menu=b;menu.setAttribute("aria-busy","true")}
}
else{
dice=b;
if(!b.hasAttribute("data-busy")){spin=b;b.setAttribute("data-busy","")}
}
}
events.forEach(function(k){w.addEventListener(k,record,true)});
w.__gwStartReady=function(){
events.forEach(function(k){w.removeEventListener(k,record,true)});
delete w.__gwStartReady;
if(spin)spin.removeAttribute("data-busy");
if(dice&&dice.isConnected)dice.click();
if(menu&&menu.isConnected){menu.removeAttribute("aria-busy");menu.click()}
}
})(window)`

export function replayStartTaps() {
	const start = window as Window & { __gwStartReady?: () => void }
	start.__gwStartReady?.()
}
