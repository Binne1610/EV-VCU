/******************************************************************************
 *
 * datastore.js
 *
 * Publish / Subscribe Event Bus
 *
 ******************************************************************************/

const DataStore = {

    subscribers: []

};

/******************************************************************************
 * Subscribe
 ******************************************************************************/

DataStore.subscribe = function(callback)
{

    if(typeof callback !== "function")
        return;

    this.subscribers.push(callback);

};

/******************************************************************************
 * Unsubscribe
 ******************************************************************************/

DataStore.unsubscribe = function(callback)
{

    this.subscribers = this.subscribers.filter(

        fn => fn !== callback

    );

};

/******************************************************************************
 * Notify All
 ******************************************************************************/

DataStore.notify = function(state)
{

    this.subscribers.forEach(callback=>{

        callback(state);

    });

};

/******************************************************************************
 * Remove All Subscribers
 ******************************************************************************/

DataStore.clear = function()
{

    this.subscribers = [];

};

/******************************************************************************
 * Number Of Subscribers
 ******************************************************************************/

DataStore.count = function()
{

    return this.subscribers.length;

};

console.log("DataStore Initialized");