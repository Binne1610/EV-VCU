/******************************************************************************
 * ringBuffer.js
 ******************************************************************************/

class RingBuffer {

    /**************************************************************************
     * Constructor
     **************************************************************************/
    constructor(size = 200) {

        // Maximum number of samples
        this.size = size;

        // Allocate memory
        this.buffer = new Array(size);

        // Next write position
        this.head = 0;

        // Current number of valid samples
        this.count = 0;
    }

    /**************************************************************************
     * Clear Buffer
     **************************************************************************/
    clear() {

        this.head = 0;

        this.count = 0;

        this.buffer.fill(null);

    }

    /**************************************************************************
     * Push New Sample
     *
     * When buffer is full:
     * overwrite the oldest sample.
     **************************************************************************/
    push(sample) {

        this.buffer[this.head] = sample;

        this.head++;

        if (this.head >= this.size) {

            this.head = 0;

        }

        if (this.count < this.size) {

            this.count++;

        }

    }

    /**************************************************************************
     * Is Buffer Empty
     **************************************************************************/
    isEmpty() {

        return this.count === 0;

    }

    /**************************************************************************
     * Is Buffer Full
     **************************************************************************/
    isFull() {

        return this.count === this.size;

    }

    /**************************************************************************
     * Number Of Samples
     **************************************************************************/
    length() {

        return this.count;

    }

    /**************************************************************************
     * Maximum Buffer Size
     **************************************************************************/
    capacity() {

        return this.size;

    }

    /**************************************************************************
     * Get Oldest Sample
     **************************************************************************/
    first() {

        if (this.isEmpty()) {

            return null;

        }

        const index =

            (this.head - this.count + this.size) % this.size;

        return this.buffer[index];

    }

    /**************************************************************************
     * Get Newest Sample
     **************************************************************************/
    last() {

        if (this.isEmpty()) {

            return null;

        }

        const index =

            (this.head - 1 + this.size) % this.size;

        return this.buffer[index];

    }

    /**************************************************************************
     * Convert Buffer To Array
     *
     * Returned order:
     * oldest ---------------> newest
     **************************************************************************/
    toArray() {

        let result = [];

        for (let i = 0; i < this.count; i++) {

            const index =

                (this.head - this.count + i + this.size)

                % this.size;

            result.push(this.buffer[index]);

        }

        return result;

    }

    /**************************************************************************
     * Iterate Every Sample
     **************************************************************************/
    forEach(callback) {

        const data = this.toArray();

        data.forEach(callback);

    }

    /**************************************************************************
     * Debug
     **************************************************************************/
    print() {

        console.table(

            this.toArray()

        );

    }

}