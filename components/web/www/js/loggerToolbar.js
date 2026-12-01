/******************************************************************************
 *
 * loggerToolbar.js
 *
 ******************************************************************************/

const LoggerToolbar = {

    initialized:false,

    elements:{}

};

/******************************************************************************
 * Cache DOM Elements
 ******************************************************************************/

LoggerToolbar.cacheDOM=function(){

    this.elements={

        start:document.getElementById("btnStartLog"),

        stop:document.getElementById("btnStopLog"),

        clear:document.getElementById("btnClearLog"),

        export:document.getElementById("btnExportCSV"),

        counter:document.getElementById("logCounter")

    };

}

/******************************************************************************
 * Initialize Logger Toolbar
 ******************************************************************************/

LoggerToolbar.init=function(){

    if(this.initialized)

        return;

    this.cacheDOM();

    this.bindEvents();

    this.subscribe();

    this.initialized=true;

}

/******************************************************************************
 * Bind Events
 ******************************************************************************/

LoggerToolbar.bindEvents=function(){

    this.elements.start.onclick=()=>{

        Logger.start();

    };

    this.elements.stop.onclick=()=>{

        Logger.stop();

    };

    this.elements.clear.onclick=()=>{

        Logger.clear();

        this.updateCounter();

    };

    this.elements.export.onclick=()=>{

        CSVExporter.download();

    };

}

/******************************************************************************
 * Subscribe to LogBuffer Updates
 ******************************************************************************/

LoggerToolbar.subscribe=function(){

    LogBuffer.subscribe(()=>{

        this.updateCounter();

    });

}

/******************************************************************************
 * Update Log Counter
 ******************************************************************************/

LoggerToolbar.updateCounter=function(){

    this.elements.counter.textContent=

        Logger.count()+" Samples";

}