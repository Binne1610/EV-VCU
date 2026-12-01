/******************************************************************************
 *
 * canMonitor.js
 *
 ******************************************************************************/

const CANMonitor={

    frames:[],

    tbody:null,

    maxFrames:1000,

    paused:false,

    initialized:false

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

CANMonitor.init=function(){

    if(this.initialized)
        return;

    this.cacheDOM();

    this.bindEvents();

    this.initialized=true;

    console.log("CAN Monitor Initialized");

}

/******************************************************************************
 * Cache DOM
 ******************************************************************************/

CANMonitor.cacheDOM=function(){

    this.tbody=document.getElementById("canTableBody");

    this.search=document.getElementById("canSearch");

    this.btnPause=document.getElementById("btnPauseCAN");

    this.btnClear=document.getElementById("btnClearCAN");

}

/******************************************************************************
 * Bind Events
 ******************************************************************************/

CANMonitor.bindEvents=function(){

    if(this.btnPause){

        this.btnPause.onclick=()=>{

            this.paused=!this.paused;

            this.btnPause.textContent=

                this.paused?

                "Resume":

                "Pause";

        };

    }

    if(this.btnClear){

        this.btnClear.onclick=()=>{

            this.clear();

        };

    }

    if(this.search){

        this.search.oninput=()=>{

            this.filter(

                this.search.value

            );

        };

    }

}

/******************************************************************************
 * Add CAN Frame
 ******************************************************************************/

CANMonitor.addFrame=function(frame){

    if(this.paused)
        return;

    this.frames.push(frame);

    if(this.frames.length>this.maxFrames)

        this.frames.shift();

    this.renderRow(frame);

}

/******************************************************************************
 * Render Row
 ******************************************************************************/

CANMonitor.renderRow=function(frame){

    if(!this.tbody)
        return;

    const row=document.createElement("tr");

    row.dataset.id=frame.id;

    row.innerHTML=`

    <td>${frame.timestamp}</td>

    <td>${frame.id}</td>

    <td>${frame.name}</td>

    <td>${frame.dlc}</td>

    <td>${frame.raw}</td>

    <td>${this.decodeText(frame.decode)}</td>

    `;

    this.tbody.prepend(row);

    while(this.tbody.rows.length>this.maxFrames)

        this.tbody.deleteRow(

            this.tbody.rows.length-1

        );

}

/******************************************************************************
 * Decode Text
 ******************************************************************************/

CANMonitor.decodeText=function(obj){

    if(!obj)
        return "";

    return Object.entries(obj)

        .map(

            ([k,v])=>`${k}: ${v}`

        )

        .join(" | ");

}

/******************************************************************************
 * Filter Rows
 ******************************************************************************/

CANMonitor.filter=function(id){

    id=id.toLowerCase();

    [...this.tbody.rows].forEach(row=>{

        row.style.display=

            row.dataset.id

            .toLowerCase()

            .includes(id)

            ?

            ""

            :

            "none";

    });

}

/******************************************************************************
 * Clear
 ******************************************************************************/

CANMonitor.clear=function(){

    this.frames=[];

    if(this.tbody)

        this.tbody.innerHTML="";

}