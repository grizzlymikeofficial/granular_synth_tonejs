import * as Tone from "tone";
import gymSample from "./audio/gym_sample.mp3";
import WaveSurfer from 'https://cdn.jsdelivr.net/npm/wavesurfer.js@7/dist/wavesurfer.esm.js'



//choppy init
// let input_grain_size = 0.08;
// let input_density = 6;
// let input_jitter = 8;

//NOTES: 
//grain_size ranges 0.08 - 2s
//input_density ranges 10 - 1 per ___
//input_jitt range 0 - 8

//init audio variables
var input_file = gymSample;
let audioContextStarted = false;
let input_grain_size = 0.08;
let input_density = 10;
let input_jitter = 0;

let max_grain_size = 2;
let max_density = 10;
let max_jitter = 8;

let current_grain_size = 2;
let current_density = 2;
let current_jitter = 0;
let current_player = null;
let current_gain = null;

const grainStartTimes = [];

//init gui variables 
let isRotating = false;
let currentKnob = null;
let currentPointer = null;
let currentText = null;
let currentProgressPercent = 0; // Global variable to store progress

//waveform generator
const wavesurfer = WaveSurfer.create({
    container: '#waveform',
    waveColor: '#9BADB9',
    progressColor: '#0D6998',
    url: gymSample,
    interact: false, 
    barWidth: 4,
    barGap: 2,
    barRadius: 2,
    interact: false, 
    height: 150,   // canvas height in px
    barHeight: 1

  })

let wsReady = false

wavesurfer.on('ready', () => {
  wsReady = true
  console.log('WaveSurfer ready')
})

//Visual Sync for input waveform only
let rafId = null
let startedAt = 0

function startVisualSync(player) {
  const duration = player.buffer.duration
  startedAt = Tone.now()

  const tick = () => {
    // elapsed playback time in seconds (mod duration if looping)
    const elapsed = (Tone.now() - startedAt) % duration

    // Drive WaveSurfer progress:
    wavesurfer.setTime(elapsed) // or wavesurfer.seekTo(elapsed / duration)

    rafId = requestAnimationFrame(tick)
  }

  cancelAnimationFrame(rafId)
  rafId = requestAnimationFrame(tick)
}

function stopVisualSync() {
  cancelAnimationFrame(rafId)
  stopGrainJumpUI()
  rafId = null
}





let grainUiTimer = null
let grainUiStartedAt = 0

function startGrainJumpUI(grainTimes, bufferDuration) {
  clearInterval(grainUiTimer)
  if (!grainTimes.length || !bufferDuration) return

  // sync jumps to the *output* timeline so the scrubber wraps with the audio loop
  const times = grainTimes.slice().sort((a, b) => a - b)
  const lastGrain = times[times.length - 1]
  grainUiStartedAt = Tone.now()

  grainUiTimer = setInterval(() => {
    if (!wsReady || !times.length) return

    const elapsed = (Tone.now() - grainUiStartedAt) % bufferDuration

    // past the last grain start: keep moving with audio instead of freezing until wrap
    let seekTime
    if (elapsed >= lastGrain) {
      seekTime = elapsed
    } else {
      let idx = 0
      for (let j = 0; j < times.length; j++) {
        if (times[j] <= elapsed) idx = j
        else break
      }
      seekTime = times[idx]
    }

    // use playing buffer duration (not wavesurfer's original file length)
    wavesurfer.seekTo(Math.min(seekTime / bufferDuration, 1))
  }, 40)
}

function stopGrainJumpUI() {
  clearInterval(grainUiTimer)
  grainUiTimer = null
}


function getNewAudioFile(){
    console.log("getting new audio file");
    const audioFileInput = document.getElementById('audio_upload');
    const audioFile = audioFileInput.files[0];
    let file = null;
    if (audioFile){
        console.log("audio file found");
        const audioFileURL = URL.createObjectURL(audioFile);
        file = audioFileURL;
    }
    else{
         file = gymSample;
    }
    return file;
}
  

function startAudio() {
    if (!audioContextStarted) {
        Tone.start(); // This resumes the audio context
        audioContextStarted = true;
        const button = document.getElementById("clickPlay");
        button.classList.add("fade-out");
        button.addEventListener("animationend", () => {
            button.style.opacity = "0";
            button.setAttribute("disabled", "");
          }, { once: true });
    }
    // Your audio code here
    console.log("Audio context started");
    // Call createAudioGrain to test it
    createAudioGrain(input_file, "output.mp3", input_grain_size, input_density, input_jitter);
}

function fadeOutAndDispose(player, gain, fade = 0.25) {
  if (!player || !gain) return;

  const t = Tone.now();
  // exponentialRampTo cannot hit 0 — use a tiny floor, then mute
  const floor = 0.0001;
  gain.gain.cancelAndHoldAtTime(t);
  if (gain.gain.value > floor) {
    gain.gain.exponentialRampTo(floor, fade, t);
  }
  gain.gain.setValueAtTime(0, t + fade);

  player.stop(t + fade);

  Tone.getContext().setTimeout(() => {
    player.dispose();
    gain.dispose();
  }, (fade + 0.05) * 1000);
  stopVisualSync();
}

function fadeInGain(gain, target = 0.8, fade = 0.25) {
  if (!gain) return;
  const t = Tone.now();
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampTo(Math.max(target, 0.0001), fade, t);
}

function startReactiveOpacity(analyser) {
    cancelAnimationFrame(rafId);
    const el = document.querySelector('#waveform'); // or .audio-container

    const gate = 0.10;       // ignore RMS below this
    const sensitivity = 100;   // how hard loudness pushes opacity
    const minOpacity = 0.1;
    const maxOpacity = 1;
    const attack = 1;     // rise speed (0..1 per frame)
    const release = 0.05;    // fall speed — lower = smoother

    let smoothed = minOpacity;

    const tick = () => {
      const data = analyser.getValue();
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      let rms = Math.sqrt(sum / data.length);

      if (rms < gate) rms = 0;

      const target = minOpacity + Math.min(rms * sensitivity, 1) * (maxOpacity - minOpacity);
      const coeff = target > smoothed ? attack : release;
      smoothed += (target - smoothed) * coeff;

      el.style.opacity = smoothed;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

    //input_file - location
    //output_fules - string
    //grain size (seconds)
    //density (seconds)
    //jitter ()
 function createAudioGrain(input_file, output_file, grain_size, density, jitter){
    const buffer = new Tone.ToneAudioBuffer(input_file, () => {
        console.log("Audio File Loaded", input_file);

        // startAudio();


        

        // Access the array data AFTER the file is loaded
        var sampleRate = buffer.sampleRate;
        var audioArray = buffer.toArray();

        // console.log("Sample rate:", sampleRate);
        // console.log("Audio array length:", audioArray.length);
        // console.log("Audio array:", audioArray);

        //convert sound to mono if audioArray has 2 channels
        if (audioArray.length == 0){
            console.error("toArray error: Audio file is empty");
        }
        else if (audioArray.length > 1){
            // console.log("Processing stereo audio...");
            const leftChannelArray = audioArray[0];
            const rightChannelArray = audioArray[1];
            audioArray = leftChannelArray.map((left,i) => (left + rightChannelArray[i])/2);
            // console.log("Converted to Mono: ", audioArray);
        }
        else {
            // console.log("Imported as Mono: ",audioArray);
        }
        //calculate samples per grain
        var samples_per_grain = Math.floor(grain_size * sampleRate);
        var grain_spacing = Math.max(sampleRate/density,1); //no fractional samples between grains
        // console.log("samples per grain:", samples_per_grain);
        // console.log("grain_spacing:",grain_spacing);

        // init output buffer as zeros, same length as current mono data
        var output = new Float32Array(audioArray.length);
        // console.log("Initialized zero output of length:", output.length);
        
        //options to add hamming window
        //windowFunction[i] = 0.54 - 0.46 * cos(2*PI*i/samplesPerGrain);
        var window = new Float32Array(samples_per_grain);
        for (let j = 0; j < samples_per_grain; j++){
            window[j] = 0.5 * (1 - Math.cos((2 * Math.PI * j) / (samples_per_grain - 1 || 1)));
        }

        
        //grains total
        const grains_total = Math.floor((audioArray.length - samples_per_grain) / grain_spacing)
        // console.log("grains_total",grains_total)

        //init grain start
        var position = 0;
        grainStartTimes.length = 0;

        for (let i = 0; i < grains_total; i++){
            var random_offset = (Math.random() - 0.5) * 2*jitter * grain_spacing; 

            //jittered grain start position
            let grain_start = position + random_offset;

            //clipping if grain start is before
            if (grain_start < 0) {
                grain_start = 0;
            }
            else if (grain_start > audioArray.length - samples_per_grain){
                grain_start = audioArray.length - samples_per_grain;
            }

            //extract grain from input
            let grain = audioArray.slice(grain_start, grain_start + samples_per_grain);
            // output placement time (not jittered source read) — drives scrubber
            grainStartTimes.push(position / sampleRate)

            // apply Hann window
            for (let k = 0; k < grain.length; k++) {
                grain[k] = grain[k] * window[k];
            }

            let output_position = position;

            //mix the grain into the output
            for (let sampleIndex = 0; sampleIndex < grain.length; sampleIndex++){
                output[output_position + sampleIndex] += grain[sampleIndex];
            }

            //advance to next grain position
            position += grain_spacing;
        } 

        // console.log("Output array:", output);
        
        // abs peak — positive-only peak can leave |sample| > 1 after scale
        let peak = 0;
        for (let ii = 0; ii < output.length; ii++){
            const a = Math.abs(output[ii]);
            if (a > peak) peak = a;
        }

        console.log("Peak value:", peak);

        if (peak > 0) {
            const scale = 0.8 / peak;
            for (let ii = 0; ii < output.length; ii++) {
                output[ii] *= scale;
            }
        }

        // drop quiet tail so loop doesn't sit on silence before restarting
        const silenceThresh = 0.001;
        let end = output.length - 1;
        while (end > 0 && Math.abs(output[end]) < silenceThresh) end--;
        // keep a tiny pad so the last Hann edge isn't hard-clipped
        end = Math.min(output.length, end + 2);
        if (end < output.length) {
            output = output.subarray(0, end);
        }
        // drop grain markers past trimmed length
        const trimmedDur = output.length / sampleRate;
        while (grainStartTimes.length && grainStartTimes[grainStartTimes.length - 1] >= trimmedDur) {
            grainStartTimes.pop();
        }

                //check if player is already playing
                if (current_player && current_gain){
                    const oldPlayer = current_player;
                     const oldGain = current_gain;
                     current_player = null;
                     current_gain = null;
                     fadeOutAndDispose(oldPlayer, oldGain, 1);
                 }

        const newBuffer = Tone.Buffer.fromArray(output, sampleRate);
        current_gain = new Tone.Gain(0).toDestination();
        const current_analyser = new Tone.Analyser("waveform", 256);
        startReactiveOpacity(current_analyser);
        current_player = new Tone.Player(newBuffer).connect(current_gain);
        current_gain.connect(current_analyser); 
        current_player.loop = true;
        current_player.start();
        fadeInGain(current_gain, 0.8, 0);
        console.log('audio playing');
        const bufferDuration = output.length / sampleRate;
        startGrainJumpUI(grainStartTimes, bufferDuration);

        //startVisualSync(current_player); //straight fwd visualization 

    });
}



//slider function
function sliderRotate(){
    document.addEventListener("mousedown", (e) => {
        // console.log(e.target.closest('.knob'));
        if(e.target.closest(".knob")){
            isRotating = true;
            currentKnob = e.target.closest(".knob");
            console.log(currentKnob.querySelector(".pointer"));
            //get child element with id or class of POINTER
            currentPointer = currentKnob.querySelector(".pointer");
             //get child element with id or class of TEXT
            currentText = currentKnob.querySelector(".text")
        }
    });
}

const rotateKnob = (e) =>{
    if(isRotating){
        //get knob that was clicked

        let knobX = currentKnob.getBoundingClientRect().left + currentKnob.clientWidth/2;
        let knobY = currentKnob.getBoundingClientRect().top + currentKnob.clientHeight/2;
        let deltaX = e.clientX - knobX;
        let deltaY = e.clientY - knobY;
        let angleRad = Math.atan2(deltaY,deltaX);
        let angleDeg = (angleRad*180)/Math.PI;
        let rotationAngle = (angleDeg - 135 + 360)%360;

        if(rotationAngle <= 270) {
            currentPointer.style.transform = `rotate(${angleDeg - 135 - 45}deg)`;
            console.log(`rotate(${angleDeg - 135 - 45}deg)`);
            let progressPercent = rotationAngle/270;
            currentText.innerHTML = `${Math.round(progressPercent*100)}`;
            currentProgressPercent = progressPercent; // Store in global variable

            //if knob 1, then update grain size, etc
            //element.className.includes('left') ---> 
            if (currentKnob.id.includes('1')) {
                current_grain_size = input_grain_size + currentProgressPercent * (max_grain_size - input_grain_size);
            }
            else if (currentKnob.id.includes('2')) {
                current_density = input_density - currentProgressPercent * (max_density - input_density);
            }
            else if (currentKnob.id.includes('3')) {
                current_jitter = input_jitter + currentProgressPercent * (max_jitter - input_jitter);
            }
           



        }
        console.log('Current Grain Size', current_grain_size);
        console.log('Current grain Density', current_grain_size);
        console.log('Current grain Jitter', current_jitter);
    }
    
}



//main call function
function main(){
    let isPlaying = false;
    let unlocked = false;
    const icon = document.getElementById("playPauseIcon")
    //set grain size to max value for init
    document.getElementById("text_1").innerHTML = 100;
    document.getElementById("pointer_1").style.transform = 'rotate(-135deg)';
    document.getElementById("text_2").innerHTML = 100;
    document.getElementById("pointer_2").style.transform = 'rotate(-135deg)';
    const btn = document.getElementById("playPauseBtn");
    icon.src = "/assets/play_button.svg";

    // first user gesture: unlock audio + show pause
    const button = document.getElementById("clickPlay");
        button.addEventListener("click", () => {
        button.classList.add("fade-out");
        button.addEventListener("animationend", () => {
            button.style.opacity = "0";
            button.setAttribute("disabled", "");
          }, { once: true });
        
    });


    document.addEventListener('click', () => {
        unlocked = true;
        startAudio();
        isPlaying = true;
        icon.src = "/assets/pause_button.svg";
    }, { once: true });

    sliderRotate();
    document.addEventListener("mousemove", rotateKnob);
    document.addEventListener("mouseup", async (e) => {
        if (e.target.closest("#playPauseBtn")) return;

        const wasRotating = isRotating;
        isRotating = false;
        // only rebuild after a knob drag — bare mouseups were stacking buffers
        if (!wasRotating || !unlocked) return;

        console.log("mouseup -> rebuilding grains");
        createAudioGrain(getNewAudioFile(), gymSample, current_grain_size, current_density, current_jitter);
    });
    //
    //watch for play-pause (skip if this same click is the unlock click)

    btn.addEventListener("click", async () => {
        if (!unlocked) return;

        if (isPlaying === true) { 
            isPlaying = false;
            const p = current_player;
            const g = current_gain;
            current_player = null;
            current_gain = null;
            fadeOutAndDispose(p,g, 1);
            icon.src = "/assets/play_button.svg"
        }
        else {
            isPlaying = true;
            createAudioGrain(getNewAudioFile(), gymSample, current_grain_size, current_density, current_jitter);
            icon.src = "/assets/pause_button.svg"
        }





    console.log("AUDIO PAUSE BUTTON HIT");
    });


}

//call main()
document.addEventListener('DOMContentLoaded',main)






//TESTING TONE JS BELOW
/*
const synth = new Tone.Synth().toDestination();




document.addEventListener('click', async function() {
    // Your code here will run after the HTML is fully loaded
    await Tone.start();
    console.log("audio is ready");

    const feedbackDelay = new Tone.FeedbackDelay("1n", 0.5).toDestination();
    
    const player = new Tone.Player({
        url: "audio/gym_sample.mp3",
        loop: true
        //delay: .1
    }
    ).connect(feedbackDelay);

    Tone.loaded().then(() => {
        player.start();
    });
});
*/

