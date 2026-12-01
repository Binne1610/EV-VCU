/******************************************************************************
 *
 * chartController.js
 *
 * Chart Control
 *
 ******************************************************************************/

const ChartController = {

    chart: null,

    paused: false

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

ChartController.init=function(chart)
{

    this.chart=chart;

}

/******************************************************************************
 * Pause
 ******************************************************************************/

ChartController.pause=function()
{

    this.paused=true;

}

/******************************************************************************
 * Resume
 ******************************************************************************/

ChartController.resume=function()
{

    this.paused=false;

}

/******************************************************************************
 * Toggle
 ******************************************************************************/

ChartController.toggle=function()
{

    this.paused=!this.paused;

}

/******************************************************************************
 * Is Paused
 ******************************************************************************/

ChartController.isPaused=function()
{

    return this.paused;

}

/******************************************************************************
 * Reset Zoom
 ******************************************************************************/

ChartController.resetZoom=function()
{

    if(!this.chart)
        return;

    this.chart.dispatchAction({

        type:"dataZoom",

        start:0,

        end:100

    });

}

/******************************************************************************
 * Clear
 ******************************************************************************/

ChartController.clear=function()
{

    if(!this.chart)
        return;

    this.chart.clear();

    this.chart.setOption(

        OptionBuilder.build()

    );

}

/******************************************************************************
 * Export PNG
 ******************************************************************************/

ChartController.exportPNG=function()
{

    if(!this.chart)
        return;

    const url=

        this.chart.getDataURL({

            pixelRatio:2,

            backgroundColor:"#ffffff"

        });

    const link=

        document.createElement("a");

    link.href=url;

    link.download="chart.png";

    link.click();

}

/******************************************************************************
 * Resize
 ******************************************************************************/

ChartController.resize=function()
{

    if(!this.chart)
        return;

    this.chart.resize();

}