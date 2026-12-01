const API = {
  version: "1.0.0",
}

/******************************************************************************
 * Send JSON Packet
 ******************************************************************************/

API.send = function(packet){

    if(!WebSocketManager){

        console.error("WebSocketManager not found.");

        return;

    }

    WebSocketManager.send(packet);

}

/******************************************************************************
 * Motor API
 ******************************************************************************/

API.motor = {};

API.motor.enable = function(){

    API.send({

        type: MessageType.COMMAND,

        command:"motor_enable"

    });

};

API.motor.disable = function(){

    API.send({

        type: MessageType.COMMAND,

        command:"motor_disable"

    });

}

API.motor.brake = function(active = true){

    API.send({

        type: MessageType.COMMAND,

        command:"motor_brake",
        
        value: active ? 1 : 0

    });

}

API.motor.setSuspended = function(suspended){
    API.send({
        type: MessageType.COMMAND,
        command: "motor_suspend",
        value: suspended ? 1 : 0
    });
}

API.motor.setReverse = function(is_reverse){

    API.send({

        type: MessageType.COMMAND,

        command: "set_reverse",

        value: is_reverse ? 1 : 0

    });

}

API.motor.resetFault = function(){
    API.send({

        type: MessageType.COMMAND,

        command:"motor_reset_fault"

    });
};

API.motor.setRPM = function(rpm){

    API.send({

        type: MessageType.COMMAND,

        command: "set_rpm",
        
        value: rpm

    });

}

API.motor.setDuty = function(duty){

    API.send({

        type: MessageType.COMMAND,

        command:"set_duty",

        value:duty

    });

}

API.motor.setCurrent = function(current){

    API.send({

        type: MessageType.COMMAND,

        command:"set_current",

        value:current

    });

}

API.motor.setReverse = function(active){
    API.send({
        type: MessageType.COMMAND,
        command: "set_reverse",
        value: active ? 1 : 0
    });
}

API.motor.clearFaults = function(){
    API.send({
        type: MessageType.COMMAND,
        command: "clear_faults"
    });
}

API.motor.setLimits = function(limits){
    API.send({
        type: MessageType.COMMAND,
        command:"set_motor_limits",
        fwd: parseFloat(limits.fwd),
        rev: parseFloat(limits.rev),
        brk: parseFloat(limits.brk),
        slew: parseFloat(limits.slew),
        v_alarm: parseFloat(limits.v_alarm),
        v_start: parseFloat(limits.v_start),
        v_end: parseFloat(limits.v_end),
        erpm: parseFloat(limits.erpm),
        t_alarm: parseFloat(limits.t_alarm),
        t_start: parseFloat(limits.t_start),
        t_end: parseFloat(limits.t_end),
        v_in_min: parseFloat(limits.v_in_min),
        v_in_max: parseFloat(limits.v_in_max),
        duty_min: parseFloat(limits.duty_min),
        duty_max: parseFloat(limits.duty_max),
        fault_t: parseFloat(limits.fault_t)
    });
}

API.motor.getLimits = function(){
    API.send({
        type: MessageType.COMMAND,
        command:"get_motor_limits"
    });
}

API.motor.setDriveMode = function(mode){
    API.send({
        type: MessageType.COMMAND,
        command:"set_drive_mode",
        value: mode
    });
}

API.motor.stop = function(){

    API.send({

        cmd:"motor_stop"

    });

}

API.saveLogger=function()
{

    API.send({

        type:MessageType.LOGGER,

        command:"save"

    });

}

/******************************************************************************
 * CAN API
 ******************************************************************************/

API.can = {};

API.can.scan = function(){

    API.send({

        type:MessageType.CAN,

        command:"scan_can"

    });

}

API.can.ping = function() {

    API.send({

        type:MessageType.HEARTBEAT,

    });

}

API.can.connect = function(id){

    API.send({

        cmd:"connect_can",

        id:id

    });

}

API.can.disconnect = function(){

    API.send({

        cmd:"disconnect_can"

    });

}

/******************************************************************************
 * Logger API
 ******************************************************************************/

API.logger={};

API.logger.start=function(){

    API.send({

        cmd:"logger_start"

    });

}

API.logger.stop=function(){

    API.send({

        cmd:"logger_stop"

    });

}

API.logger.download=function(){

    API.send({

        cmd:"logger_download"

    });

}

/******************************************************************************
 * System API
 ******************************************************************************/

API.system={};

API.system.save=function(){

    API.send({

        cmd:"save_config"

    });

}

API.system.load=function(){

    API.send({

        cmd:"load_config"

    });

}

API.system.restart=function(){

    API.send({

        cmd:"restart"

    });

}

API.system.resetFault=function(){

    API.send({

        cmd:"reset_fault"

    });

}

/******************************************************************************
 * Initialize API
 ******************************************************************************/

API.init=function(){

    console.log("--------------------------------");

    console.log("API Initialized");

    console.log("Version :",this.version);

    console.log("--------------------------------");

}