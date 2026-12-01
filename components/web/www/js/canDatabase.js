/******************************************************************************
 *
 * canDatabase.js
 *
 ******************************************************************************/

const CANDatabase={

    frames:new Map(),

    listeners:[]

};

/******************************************************************************
 * Update
 ******************************************************************************/

CANDatabase.update=function(frame)
{

    this.frames.set(

        frame.id,

        frame

    );

    this.notify(frame);

}

/******************************************************************************
 * Get Frame
 ******************************************************************************/

CANDatabase.get=function(id)
{

    return this.frames.get(id);

}

/******************************************************************************
 * Get All
 ******************************************************************************/

CANDatabase.getAll=function()
{

    return [...this.frames.values()];

}

CANDatabase.has=function(id)
{

    return this.frames.has(id);

}

CANDatabase.clear=function()
{

    this.frames.clear();

}

CANDatabase.subscribe=function(callback)
{

    this.listeners.push(callback);

}

CANDatabase.notify=function(frame)
{

    this.listeners.forEach(callback=>{

        callback(frame);

    });

}