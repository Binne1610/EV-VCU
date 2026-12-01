/******************************************************************************
 *
 * csvExporter.js
 *
 ******************************************************************************/

const CSVExporter = {};

/******************************************************************************
 * Create Header
 ******************************************************************************/

CSVExporter.createHeader = function ()
{

    return [

        "Time (s)",
 
        "RPM",

        "Voltage (V)",

        "Current",

        "Power (W)",

        "Motor Temperature (°C)",

        "Duty Cycle (%)",

        "Fault"

    ];

};

/******************************************************************************
 * Create Row
 ******************************************************************************/

CSVExporter.createRow = function (row)
{

    return [

        row.time,

        row.rpm,

        row.voltage,

        row.current,

        row.power,

        row.temperature,

        row.duty,

        row.fault

    ];

};

/******************************************************************************
 * Build CSV
 ******************************************************************************/

CSVExporter.build = function ()
{

    const rows = LogBuffer.getAll();

    const csv = [];

    csv.push(

        this.createHeader().join(",")

    );

    rows.forEach(row=>{

        csv.push(

            this.createRow(row).join(",")

        );

    });

    return csv.join("\n");

};

/******************************************************************************
 * Download CSV
 ******************************************************************************/

CSVExporter.download = function ()
{

    const csv = this.build();

    const blob = new Blob(

        [csv],

        {

            type:"text/csv"

        }

    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =

        "motor_log.csv";

    link.click();

    URL.revokeObjectURL(url);

};