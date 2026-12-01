/******************************************************************************
 *
 * optionBuilder.js
 *
 * ECharts Option Builder
 *
 ******************************************************************************/

const OptionBuilder = {};

/******************************************************************************
 * Theme
 ******************************************************************************/

OptionBuilder.theme = {

    background: "#262a2f",

    textColor: "#d0d0d0",

    gridColor: "#444",

    axisColor: "#888"

};

/******************************************************************************
 * Build Chart Option
 ******************************************************************************/

OptionBuilder.build = function ()
{

    return {

        backgroundColor: this.theme.background,

        animation: false,

        tooltip: this.buildTooltip(),

        legend: this.buildLegend(),

        toolbox: this.buildToolbox(),

        grid: this.buildGrid(),

        xAxis: this.buildXAxis(),

        yAxis: this.buildYAxis(),

        dataZoom: this.buildZoom(),

        series: SeriesBuilder.build()

    };

};

/******************************************************************************
 * Grid
 ******************************************************************************/

OptionBuilder.buildGrid = function ()
{

    return {

        left: "1%",

        right: "2%",

        top: "6%",

        bottom: "6%",

        containLabel: true

    };

};

/******************************************************************************
 * Tooltip
 ******************************************************************************/

OptionBuilder.buildTooltip = function ()
{

    return {

        trigger: "axis",

        axisPointer: {

            type: "cross"

        }

    };

};

/******************************************************************************
 * Legend
 ******************************************************************************/

OptionBuilder.buildLegend = function ()
{

    return {

        top: 10,

        textStyle: {

            color: this.theme.textColor

        }

    };

};

/******************************************************************************
 * Toolbox
 ******************************************************************************/

OptionBuilder.buildToolbox = function ()
{

    return {

        show: true,

        right: 20,

        feature: {

            saveAsImage: {}

        }

    };

};

/******************************************************************************
 * X Axis
 ******************************************************************************/

OptionBuilder.buildXAxis = function ()
{

    return {

        type: "category",

        boundaryGap: false,

        data: [],

        name: "Seconds (s)",

        nameLocation: "middle",

        nameGap: 28,

        nameTextStyle: {

            color: this.theme.textColor

        },

        axisLine: {

            lineStyle: {

                color: this.theme.axisColor

            }

        },

        axisLabel: {

            color: this.theme.textColor

        }

    };

};

/******************************************************************************
 * Y Axis
 ******************************************************************************/

OptionBuilder.buildYAxis = function ()
{

    return {

        type: "value",

        scale: true,

        min: 0,

        axisLine: {

            lineStyle: {

                color: this.theme.axisColor

            }

        },

        splitLine: {

            lineStyle: {

                color: this.theme.gridColor

            }

        },

        axisLabel: {

            color: this.theme.textColor

        }

    };

};

/******************************************************************************
 * Data Zoom
 ******************************************************************************/

OptionBuilder.buildZoom = function ()
{

    return [

        {

            type: "inside",

            xAxisIndex: 0,

            filterMode: "none",

            zoomOnMouseWheel: true,

            moveOnMouseMove: true

        },

        {

            type: "inside",

            yAxisIndex: 0,

            filterMode: "none",

            zoomOnMouseWheel: true,

            moveOnMouseMove: true

        }

    ];

};

/******************************************************************************
 * Dark Mode
 ******************************************************************************/

OptionBuilder.setDark = function ()
{

    this.theme.background = "#262a2f";

    this.theme.textColor = "#dddddd";

    this.theme.gridColor = "#444";

};

/******************************************************************************
 * Light Mode
 ******************************************************************************/

OptionBuilder.setLight = function ()
{

    this.theme.background = "#ffffff";

    this.theme.textColor = "#111";

    this.theme.gridColor = "#cccccc";

};

/******************************************************************************
 * Rebuild
 ******************************************************************************/

OptionBuilder.refresh = function ()
{

    return this.build();

};