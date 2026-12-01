/******************************************************************************
 *
 * objectPath.js
 *
 * Read Nested Object By Path
 *
 ******************************************************************************/

const ObjectPath = {};

/******************************************************************************
 * Get Value
 ******************************************************************************/

ObjectPath.get = function (object, path)
{

    if (!object || !path)
        return undefined;

    const keys = path.split(".");

    let result = object;

    for (const key of keys)
    {

        if (result == null)
            return undefined;

        result = result[key];

    }

    return result;

};