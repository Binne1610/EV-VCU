/******************************************************************************
 *
 * chartToolbar.js
 *
 * Toolbar For Realtime Chart
 *
 ******************************************************************************/

const ChartToolbar = {

    initialized: false,

    elements: {}

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

ChartToolbar.init = function ()
{

    if(this.initialized)
        return;

    this.cacheDOM();

    this.bindEvents();

    this.initialized = true;

    console.log("ChartToolbar Initialized");

}

/******************************************************************************
 * Cache DOM
 ******************************************************************************/

ChartToolbar.cacheDOM=function()
{

    this.elements={

        pause:document.getElementById("btnPause"),

        clear:document.getElementById("btnClear"),

        png:document.getElementById("btnPNG"),

        reset:document.getElementById("btnResetZoom")

    };

}

/******************************************************************************
 * Bind Events
 ******************************************************************************/

ChartToolbar.bindEvents=function()
{

    if(this.elements.pause)
    {

        this.elements.pause.onclick=()=>{

            ChartController.toggle();

            this.updateButton();

        };

    }

    if(this.elements.clear)
    {

        this.elements.clear.onclick=()=>{

            RealtimeChart.clear();

        };

    }

    if(this.elements.png)
    {

        this.elements.png.onclick=()=>{

            ChartController.exportPNG();

        };

    }

    if(this.elements.reset)
    {

        this.elements.reset.onclick=()=>{

            ChartController.resetZoom();

        };

    }

}

/******************************************************************************
 * Update Pause Button
 ******************************************************************************/

ChartToolbar.updateButton=function()
{

    if(!this.elements.pause)
        return;

    if(ChartController.isPaused())
    {

        this.elements.pause.textContent="Resume";

        this.elements.pause.classList.add("btn-success");

        this.elements.pause.classList.remove("btn-warning");

    }
    else
    {

        this.elements.pause.textContent="Pause";

        this.elements.pause.classList.add("btn-warning");

        this.elements.pause.classList.remove("btn-success");

    }

}

/******************************************************************************
 * Reset
 ******************************************************************************/

ChartToolbar.reset=function()
{

    this.updateButton();

}

window.addEventListener("DOMContentLoaded",()=>{

    ChartToolbar.init();

});