// Before the startup search commits, discrete events can make React synchronously hydrate the entire document.
// Keep focus/typing native. Hold a native submit and JavaScript control presses for their real handlers; the existing
// replay-pending outline gives immediate feedback, and a press is replayed after the ready page has painted.
export const NATIVE_SEARCH_KEY = "__gwNativeStartSearch"
export const NATIVE_SEARCH_SCRIPT = `(function(w){
var k="${NATIVE_SEARCH_KEY}";if(w[k])return;
var types=["pointerdown","pointerup","touchstart","touchend","mousedown","mouseup","click","keydown","keypress","keyup","beforeinput","focusin","focusout","input","textInput","compositionstart","compositionupdate","compositionend","paste","cut","copy","select","selectstart","selectionchange","contextmenu","change","submit"],timer,path=w.location.pathname;
function unmark(){if(s.pressed)s.pressed.removeAttribute("data-replay-pending")}
var s=w[k]={submitted:false,trigger:"enter",finish:function(replay){
types.forEach(function(t){w.removeEventListener(t,on,true)});delete w[k];clearTimeout(timer);unmark();
var tapped=s.tapped;if(tapped)w.requestAnimationFrame(function(){setTimeout(function(){if(tapped.isConnected&&Date.now()-s.time<1e4&&w.location.pathname===path&&tapped.getAttribute("aria-expanded")!=="true"&&!tapped.closest("[inert],[disabled],[aria-disabled=true]")){if(replay)replay(function(){tapped.click()});else tapped.click()}},0)});
return s.submitted}};
function on(e){
var el=e.type==="selectionchange"?w.document.activeElement:e.target;if(!el||!el.closest)return;
var nav=el.closest("button[data-account-key],a[data-area-key][aria-haspopup=dialog],.start-moods button[aria-expanded],.start-how-room,.sb-tabs button");
if(nav){
if(e.type==="pointerdown"){unmark();s.pressed=nav;nav.setAttribute("data-replay-pending","")}
if(e.type==="click"){if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button>0){e.stopPropagation();return}e.preventDefault();s.time=Date.now();s.tapped=s.tapped===nav&&nav.hasAttribute("aria-expanded")?null:nav;clearTimeout(timer);if(!s.tapped)unmark();else timer=setTimeout(function(){s.tapped=null;unmark()},1e4)}
e.stopPropagation();return}
var f=el.closest("form.start-bar");if(!f)return;
if(e.type==="pointerdown"){s.tapped=null;unmark()}
if(e.type==="keydown"&&e.key==="Enter")s.trigger="enter";
if(e.type==="click"&&el.closest(".start-pill-go")&&(e.detail!==0||w.document.activeElement.id!=="start-search-input"))s.trigger="search_button";
if(e.type==="submit"){e.preventDefault();s.submitted=true}else if(el.id!=="start-search-input"&&!el.closest(".start-pill-go"))return;
e.stopPropagation()}
types.forEach(function(t){w.addEventListener(t,on,true)})})(window)`.replace(/\n/g, "")

export type NativeSearchWindow = Window & {
	[NATIVE_SEARCH_KEY]?: {
		trigger?: "enter" | "search_button"
		finish(replay?: (run: () => void) => void): boolean
	}
}
