/******************************************************************************
 *
 * seriesBuilder.js
 *
 * Build ECharts Series Automatically
 *
 ******************************************************************************/

const SeriesBuilder = {

    /**
     * Build all visible channels
     */
    build() {

        const series = [];

        const channels = ChartChannel.channels;

        Object.keys(channels).forEach(key => {

            const channel = channels[key];

            if (!channel.visible)
                return;

            series.push({

                id: key,

                name: channel.name,

                type: "line",

                showSymbol: false,

                symbol: "none",

                smooth: true,

                animation: false,

                connectNulls: true,

                lineStyle: {

                    width: 2,

                    color: channel.color

                },

                itemStyle: {

                    color: channel.color

                },

                emphasis: {

                    focus: "series"

                },

                data: []

            });

        });

        return series;

    }

};

/******************************************************************************
 * Refresh Series
 ******************************************************************************/

SeriesBuilder.refresh = function () {

    return this.build();

};

/******************************************************************************
 * Get Visible Channels
 ******************************************************************************/

SeriesBuilder.getVisibleChannels = function () {

    const list = [];

    const channels = ChartChannel.channels;

    Object.keys(channels).forEach(key => {

        if (channels[key].visible)
            list.push(key);

    });

    return list;

};

/******************************************************************************
 * Get Channel Color
 ******************************************************************************/

SeriesBuilder.getColor = function(name)
{

    if(!ChartChannel.channels[name])

        return "#ffffff";

    return ChartChannel.channels[name].color;

}

/******************************************************************************
 * Get Channel Name
 ******************************************************************************/

SeriesBuilder.getName = function(name)
{

    if(!ChartChannel.channels[name])

        return name;

    return ChartChannel.channels[name].name;

}